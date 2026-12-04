import { safeStorage } from "electron";
import { existsSync } from "node:fs";
import { promises as fs } from "node:fs";
import path from "node:path";
import type { AppState, Credential, Group } from "../shared/types";
import { DEFAULT_SETTINGS, EMPTY_STATE } from "../shared/types";
import { atomicWrite, clone } from "./utils";

export type StateEmitter = (state: AppState) => void;
export type SecretInput = { password?: string; privateKey?: string; passphrase?: string };
type EncryptedSecrets = Record<string, Partial<Record<keyof SecretInput, string>>>;

function validArray<T>(value: unknown, name: string): T[] {
  if (!Array.isArray(value)) throw new Error(`Estado persistido inválido: "${name}" não é uma lista.`);
  return value as T[];
}

function loadState(value: unknown): AppState {
  if (!value || typeof value !== "object") throw new Error("Estado persistido inválido.");
  const source = value as Partial<AppState>;
  if (source.version !== 1) throw new Error("Versão do arquivo de estado não suportada.");
  const state: AppState = {
    version: 1,
    groups: validArray<Group>(source.groups, "groups"),
    hosts: validArray(source.hosts, "hosts"),
    credentials: validArray<Credential>(source.credentials, "credentials"),
    snippets: validArray(source.snippets, "snippets"),
    forwardings: validArray(source.forwardings, "forwardings"),
    knownHosts: validArray(source.knownHosts, "knownHosts"),
    logs: validArray(source.logs, "logs"),
    settings: { ...DEFAULT_SETTINGS, ...(source.settings ?? {}) },
    hostsFilePath: typeof source.hostsFilePath === "string" ? source.hostsFilePath : undefined,
    dirty: source.dirty === true,
  };
  // Credentials contain public metadata only. Explicitly discard accidental legacy plaintext fields.
  state.credentials = state.credentials.map((credential) => ({
    id: credential.id,
    type: credential.type,
    label: credential.label,
    username: credential.username,
    publicKey: credential.publicKey,
    fingerprint: credential.fingerprint,
    hasPassphrase: credential.hasPassphrase === true,
    createdAt: credential.createdAt,
    updatedAt: credential.updatedAt,
  }));
  return state;
}

export class AppStore {
  private state: AppState = clone(EMPTY_STATE);
  private queue: Promise<void> = Promise.resolve();
  private pendingLogChunks = new Map<string, string[]>();
  private logTimer: NodeJS.Timeout | undefined;
  private flushingLogs: Promise<void> | undefined;

  constructor(
    private readonly directory: string,
    private readonly emit: StateEmitter,
  ) {}

  private get statePath() { return path.join(this.directory, "state.json"); }

  async load(): Promise<void> {
    await fs.mkdir(this.directory, { recursive: true });
    if (!existsSync(this.statePath)) return;
    const text = await fs.readFile(this.statePath, "utf8");
    try {
      this.state = loadState(JSON.parse(text));
    } catch (error) {
      throw new Error(`Não foi possível carregar ${this.statePath}. O arquivo foi preservado. ${error instanceof Error ? error.message : ""}`);
    }
  }

  get(): AppState {
    return clone(this.state);
  }

  /** Serializable copy-on-write transaction: failed disk writes do not publish partial state. */
  update<T>(mutator: (state: AppState) => T | Promise<T>, dirty?: boolean): Promise<T> {
    let result: T;
    const run = async () => {
      const next = clone(this.state);
      result = await mutator(next);
      if (dirty !== undefined) next.dirty = dirty;
      await atomicWrite(this.statePath, `${JSON.stringify(next, null, 2)}\n`);
      this.state = next;
      this.emit(clone(next));
    };
    const pending = this.queue.then(run, run);
    this.queue = pending.then(() => undefined, () => undefined);
    return pending.then(() => result);
  }

  appendLog(logId: string, data: string): void {
    if (!data || !this.state.logs.some((log) => log.id === logId)) return;
    const chunks = this.pendingLogChunks.get(logId) ?? [];
    chunks.push(data);
    this.pendingLogChunks.set(logId, chunks);
    if (this.logTimer) return;
    this.logTimer = setTimeout(() => {
      this.logTimer = undefined;
      void this.flushLogs().catch((error) => console.error("Falha ao persistir log:", error));
    }, 750);
    this.logTimer.unref();
  }

  flushLogs(): Promise<void> {
    if (this.flushingLogs) return this.flushingLogs;
    if (this.logTimer) {
      clearTimeout(this.logTimer);
      this.logTimer = undefined;
    }
    const chunks = new Map(this.pendingLogChunks);
    if (![...chunks.values()].some((items) => items.length)) return Promise.resolve();
    this.flushingLogs = this.update((state) => {
      for (const [logId, entries] of chunks) {
        const log = state.logs.find((item) => item.id === logId);
        if (!log) continue;
        log.content += entries.join("");
        this.pendingLogChunks.delete(logId);
      }
    }).catch((error) => {
      console.error("Não foi possível salvar o conteúdo do log:", error);
    }).finally(() => {
      this.flushingLogs = undefined;
    });
    return this.flushingLogs;
  }

  async flush(): Promise<void> {
    await this.flushLogs();
    await this.queue;
  }
}

export class SecretStore {
  private secrets: EncryptedSecrets = {};
  private queue: Promise<void> = Promise.resolve();
  private readonly filePath: string;

  constructor(directory: string) {
    this.filePath = path.join(directory, "secrets.json");
  }

  async load(): Promise<void> {
    if (!existsSync(this.filePath)) return;
    const parsed: unknown = JSON.parse(await fs.readFile(this.filePath, "utf8"));
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      throw new Error("O arquivo de segredos cifrados é inválido; ele foi preservado.");
    }
    this.secrets = parsed as EncryptedSecrets;
  }

  async assertAvailable(): Promise<void> {
    if (process.platform !== "linux") throw new Error("Este build oferece armazenamento de segredos somente no Linux.");
    if (safeStorage.getSelectedStorageBackend() === "basic_text") {
      throw new Error("Backend basic_text recusado: configure GNOME Keyring, KWallet ou o Secret Portal. Nenhum segredo foi salvo.");
    }
    if (!await safeStorage.isAsyncEncryptionAvailable()) {
      throw new Error("Secret Portal/keyring indisponível. Nenhum segredo foi salvo ou lido.");
    }
  }

  private async encrypt(value: string): Promise<string> {
    await this.assertAvailable();
    return `safeStorage:v2:${(await safeStorage.encryptStringAsync(value)).toString("base64")}`;
  }

  private async decrypt(value: string): Promise<string> {
    await this.assertAvailable();
    if (!value.startsWith("safeStorage:v1:") && !value.startsWith("safeStorage:v2:")) {
      throw new Error("Formato de segredo cifrado não suportado.");
    }
    const encrypted = Buffer.from(value.slice(value.indexOf(":", "safeStorage".length + 1) + 1), "base64");
    const decrypted = await safeStorage.decryptStringAsync(encrypted);
    return decrypted.result;
  }

  async get(credentialId: string): Promise<SecretInput> {
    const encrypted = this.secrets[credentialId];
    if (!encrypted) return {};
    const result: SecretInput = {};
    if (encrypted.password) result.password = await this.decrypt(encrypted.password);
    if (encrypted.privateKey) result.privateKey = await this.decrypt(encrypted.privateKey);
    if (encrypted.passphrase) result.passphrase = await this.decrypt(encrypted.passphrase);
    return result;
  }

  async set(credentialId: string, input: SecretInput, replace: boolean): Promise<void> {
    await this.assertAvailable();
    const next = clone(this.secrets);
    const current: Partial<Record<keyof SecretInput, string>> = replace ? {} : { ...next[credentialId] };
    if (input.password !== undefined) current.password = await this.encrypt(input.password);
    if (input.privateKey !== undefined) current.privateKey = await this.encrypt(input.privateKey);
    if (input.passphrase !== undefined) current.passphrase = await this.encrypt(input.passphrase);
    next[credentialId] = current;
    return this.write(next);
  }

  delete(credentialId: string): Promise<void> {
    if (!this.secrets[credentialId]) return Promise.resolve();
    const next = clone(this.secrets);
    delete next[credentialId];
    return this.write(next);
  }

  private write(next: EncryptedSecrets): Promise<void> {
    const run = async () => {
      await atomicWrite(this.filePath, `${JSON.stringify(next, null, 2)}\n`);
      this.secrets = next;
    };
    const pending = this.queue.then(run, run);
    this.queue = pending.then(() => undefined, () => undefined);
    return pending;
  }
}

/** Recomputes counts for the complete group subtree represented by Host.groupPath. */
export function recomputeGroupCounts(state: AppState): void {
  const byId = new Map(state.groups.map((group) => [group.id, group]));
  const fullPath = (group: Group): string => {
    const parts: string[] = [];
    const visited = new Set<string>();
    let current: Group | undefined = group;
    while (current && !visited.has(current.id)) {
      visited.add(current.id);
      parts.unshift(current.name);
      current = current.parentId ? byId.get(current.parentId) : undefined;
    }
    return parts.join("/").toLocaleLowerCase();
  };
  for (const group of state.groups) {
    const groupPath = fullPath(group);
    group.hostCount = state.hosts.filter((host) => {
      const hostPath = (host.groupPath ?? "").toLocaleLowerCase();
      return hostPath === groupPath || hostPath.startsWith(`${groupPath}/`);
    }).length;
  }
}
