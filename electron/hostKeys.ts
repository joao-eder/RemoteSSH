import { BrowserWindow, dialog } from "electron";
import { createHash } from "node:crypto";
import type { HostKeyEvent, KnownHost } from "../shared/types";
import type { AppStore } from "./store";
import { id, now, readTextFile, requiredString } from "./utils";

export type DescribedHostKey = Omit<HostKeyEvent, "requestId" | "changed">;
type PendingDecision = {
  resolve: (trusted: boolean) => void;
  timer: NodeJS.Timeout;
  abort?: () => void;
};

export function describeHostKey(hostname: string, port: number, key: Buffer): DescribedHostKey {
  if (key.length < 4) throw new Error("O servidor enviou uma chave de host truncada.");
  const typeLength = key.readUInt32BE(0);
  if (typeLength < 1 || typeLength > 128 || key.length < 4 + typeLength) {
    throw new Error("O servidor enviou uma chave de host inválida.");
  }
  return {
    hostname,
    port,
    keyType: key.subarray(4, 4 + typeLength).toString("ascii"),
    publicKey: key.toString("base64"),
    fingerprint: `SHA256:${createHash("sha256").update(key).digest("base64").replace(/=+$/, "")}`,
  };
}

export function knownHostFromKey(hostname: string, port: number, key: DescribedHostKey, previous?: KnownHost): KnownHost {
  return {
    id: previous?.id ?? id(),
    hostname: hostname.toLocaleLowerCase(),
    port,
    keyType: key.keyType,
    publicKey: key.publicKey,
    fingerprint: key.fingerprint,
    createdAt: previous?.createdAt ?? now(),
  };
}

function decodePublicKey(text: string, declaredType: string): Buffer {
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(text)) throw new Error("Chave pública não é Base64 válido.");
  const key = Buffer.from(text, "base64");
  const described = describeHostKey("import", 22, key);
  if (described.keyType !== declaredType) {
    throw new Error(`Tipo declarado (${declaredType}) não corresponde ao conteúdo da chave (${described.keyType}).`);
  }
  return key;
}

export class HostKeyService {
  private pending = new Map<string, PendingDecision>();

  constructor(
    private readonly store: AppStore,
    private readonly emit: (event: HostKeyEvent) => void,
  ) {}

  find(hostname: string, port: number): KnownHost | undefined {
    return this.store.get().knownHosts.find((item) =>
      item.hostname.toLocaleLowerCase() === hostname.toLocaleLowerCase() && item.port === port);
  }

  async request(key: DescribedHostKey, changed: boolean, signal?: AbortSignal): Promise<boolean> {
    if (signal?.aborted) return false;
    const requestId = id();
    const decision = new Promise<boolean>((resolve) => {
      const abort = () => {
        this.pending.delete(requestId);
        resolve(false);
      };
      const timer = setTimeout(() => {
        this.pending.delete(requestId);
        resolve(false);
      }, 5 * 60 * 1000);
      timer.unref();
      const pending: PendingDecision = { resolve, timer, abort };
      this.pending.set(requestId, pending);
      signal?.addEventListener("abort", abort, { once: true });
    });
    this.emit({ requestId, ...key, changed });
    return decision;
  }

  async decision(input: unknown): Promise<void> {
    if (!input || typeof input !== "object") throw new Error("Decisão de chave inválida.");
    const { requestId, trust } = input as { requestId?: unknown; trust?: unknown };
    if (typeof requestId !== "string" || typeof trust !== "boolean") throw new Error("Decisão de chave inválida.");
    const pending = this.pending.get(requestId);
    if (!pending) throw new Error("Solicitação de verificação expirada ou inexistente.");
    this.pending.delete(requestId);
    clearTimeout(pending.timer);
    pending.resolve(trust);
  }

  async trust(key: DescribedHostKey): Promise<KnownHost> {
    return this.store.update((state) => {
      const index = state.knownHosts.findIndex((item) =>
        item.hostname.toLocaleLowerCase() === key.hostname.toLocaleLowerCase() && item.port === key.port);
      const saved = knownHostFromKey(key.hostname, key.port, key, index >= 0 ? state.knownHosts[index] : undefined);
      if (index >= 0) state.knownHosts[index] = saved;
      else state.knownHosts.push(saved);
      return saved;
    });
  }

  async delete(knownHostId: unknown): Promise<void> {
    const keyId = requiredString(knownHostId, "ID do known host", 128);
    await this.store.update((state) => {
      const index = state.knownHosts.findIndex((item) => item.id === keyId);
      if (index < 0) throw new Error("Known host não encontrado.");
      state.knownHosts.splice(index, 1);
    });
  }

  async importFiles(getWindow: () => BrowserWindow | undefined): Promise<{ imported: number; skipped: number } | null> {
    const owner = getWindow();
    const options = {
      title: "Importar known_hosts",
      properties: ["openFile", "multiSelections"] as Array<"openFile" | "multiSelections">,
      filters: [{ name: "OpenSSH known_hosts", extensions: ["txt", "known_hosts", "*"] }],
    };
    const result = owner ? await dialog.showOpenDialog(owner, options) : await dialog.showOpenDialog(options);
    if (result.canceled || !result.filePaths.length) return null;
    const imported: DescribedHostKey[] = [];
    let skipped = 0;
    for (const filePath of result.filePaths) {
      const text = await readTextFile(filePath, 20 * 1024 * 1024);
      const lines = text.split(/\r?\n/);
      for (let lineIndex = 0; lineIndex < lines.length; lineIndex += 1) {
        const line = lines[lineIndex].trim();
        if (!line || line.startsWith("#")) continue;
        const fields = line.split(/\s+/);
        if (fields[0].startsWith("@") || fields[0].startsWith("|") || fields[0].includes("*") || fields[0].includes("?")) {
          skipped += 1;
          continue;
        }
        if (fields.length < 3) throw new Error(`${filePath}:${lineIndex + 1}: linha known_hosts inválida.`);
        const hostnames = fields[0].split(",");
        for (const endpoint of hostnames) {
          let hostname = endpoint.toLocaleLowerCase();
          let port = 22;
          const bracketed = /^\[([^\]]+)]:(\d+)$/.exec(endpoint);
          if (bracketed) {
            hostname = bracketed[1].toLocaleLowerCase();
            port = Number(bracketed[2]);
            if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error(`${filePath}:${lineIndex + 1}: porta inválida.`);
          }
          if (!hostname || hostname.includes("/")) throw new Error(`${filePath}:${lineIndex + 1}: hostname inválido.`);
          try {
            const key = decodePublicKey(fields[2], fields[1]);
            imported.push(describeHostKey(hostname, port, key));
          } catch (error) {
            throw new Error(`${filePath}:${lineIndex + 1}: ${error instanceof Error ? error.message : "chave inválida"}`);
          }
        }
      }
    }
    if (!imported.length && !skipped) return { imported: 0, skipped: 0 };
    await this.store.update((state) => {
      for (const key of imported) {
        const index = state.knownHosts.findIndex((item) => item.hostname === key.hostname && item.port === key.port);
        const saved = knownHostFromKey(key.hostname, key.port, key, index >= 0 ? state.knownHosts[index] : undefined);
        if (index >= 0) state.knownHosts[index] = saved;
        else state.knownHosts.push(saved);
      }
    });
    return { imported: imported.length, skipped };
  }

  rejectAll(): void {
    for (const pending of this.pending.values()) {
      clearTimeout(pending.timer);
      pending.resolve(false);
    }
    this.pending.clear();
  }
}
