import { BrowserWindow, dialog } from "electron";
import path from "node:path";
import type { AppState, Host } from "../shared/types";
import { CredentialService } from "./credentials";
import { CSV_TEMPLATE, deduplicateHosts, hostsFromCsv, hostsToCsv, type ParsedHostsFile } from "./csv";
import { AppStore, recomputeGroupCounts, SecretStore } from "./store";
import { atomicWrite, id, readTextFile } from "./utils";

export type CsvOpenResult = { state: AppState; path: string; imported: number; skipped: number };

function ensureGroups(state: AppState, host: Host): void {
  if (!host.groupPath) return;
  let parentId: string | undefined;
  for (const name of host.groupPath.split("/").map((part) => part.trim()).filter(Boolean)) {
    let group = state.groups.find((item) => item.parentId === parentId && item.name.toLocaleLowerCase() === name.toLocaleLowerCase());
    if (!group) {
      group = { id: id(), name, parentId, hostCount: 0 };
      state.groups.push(group);
    }
    parentId = group.id;
  }
}

export class CsvService {
  constructor(
    private readonly store: AppStore,
    private readonly secrets: SecretStore,
    private readonly credentials: CredentialService,
    private readonly getWindow: () => BrowserWindow | undefined,
  ) {}

  async open(input: unknown): Promise<CsvOpenResult | null> {
    if (!input || typeof input !== "object") throw new Error("Modo de abertura CSV ausente.");
    const mode = (input as { mode?: unknown }).mode;
    if (mode !== "open" && mode !== "import") throw new Error("Modo CSV inválido; use open ou import.");
    if (mode === "open" && this.store.get().dirty && !await this.confirmReplace()) return null;
    const owner = this.getWindow();
    const options = {
      title: mode === "open" ? "Abrir arquivo de hosts" : "Importar hosts CSV",
      properties: ["openFile"] as Array<"openFile">,
      filters: [{ name: "CSV", extensions: ["csv"] }, { name: "Todos os arquivos", extensions: ["*"] }],
    };
    const picked = owner ? await dialog.showOpenDialog(owner, options) : await dialog.showOpenDialog(options);
    if (picked.canceled || !picked.filePaths[0]) return null;
    const filePath = picked.filePaths[0];
    const parsed = hostsFromCsv(await readTextFile(filePath));
    const existing = mode === "import" ? this.store.get().hosts : [];
    const deduplicated = deduplicateHosts(existing, parsed.hosts);
    const accepted = new Set(deduplicated.hosts.map((host) => host.id));
    parsed.hosts = deduplicated.hosts;
    parsed.passwords = parsed.passwords.filter((item) => accepted.has(item.hostId));

    // Fail closed before touching AppState when passwords cannot be encrypted.
    if (parsed.passwords.length) await this.secrets.assertAvailable();
    await this.attachCredentials(parsed);
    const state = await this.store.update((next) => {
      if (mode === "open") {
        next.groups = parsed.groups;
        next.hosts = parsed.hosts;
        next.hostsFilePath = filePath;
      } else {
        for (const host of parsed.hosts) {
          ensureGroups(next, host);
          next.hosts.push(host);
        }
      }
      recomputeGroupCounts(next);
      return next;
    }, mode === "import" ? true : false);
    return { state, path: filePath, imported: parsed.hosts.length, skipped: deduplicated.skipped };
  }

  private async attachCredentials(parsed: ParsedHostsFile): Promise<void> {
    for (const secret of parsed.passwords) {
      const host = parsed.hosts.find((item) => item.id === secret.hostId);
      if (!host) continue;
      const label = `CSV: ${host.username}@${host.address}:${host.port}/${host.protocol}`;
      const existing = this.store.get().credentials.find((credential) =>
        credential.type === "password" && credential.label === label);
      const credential = await this.credentials.upsert({
        id: existing?.id,
        type: "password",
        label,
        username: host.username || undefined,
        password: secret.password,
      });
      host.credentialId = credential.id;
    }
  }

  private async confirmReplace(): Promise<boolean> {
    const owner = this.getWindow();
    const options = {
      type: "warning" as const,
      title: "Alterações de hosts não salvas",
      message: "Abrir outro CSV substituirá a lista atual de hosts.",
      detail: "Salve as alterações, descarte-as ou cancele. Credenciais e demais dados não serão apagados.",
      buttons: ["Salvar", "Descartar", "Cancelar"],
      defaultId: 0,
      cancelId: 2,
      noLink: true,
    };
    const result = owner ? await dialog.showMessageBox(owner, options) : await dialog.showMessageBox(options);
    if (result.response === 2) return false;
    if (result.response === 1) return true;
    return Boolean(await this.save());
  }

  async save(): Promise<string | null> {
    let filePath = this.store.get().hostsFilePath;
    if (!filePath) {
      filePath = (await this.pickSavePath("Salvar arquivo de hosts", "hosts.csv")) ?? undefined;
      if (!filePath) return null;
    }
    const state = this.store.get();
    await atomicWrite(filePath, hostsToCsv(state.groups, state.hosts));
    await this.store.update((next) => {
      next.hostsFilePath = filePath;
    }, false);
    return filePath;
  }

  async export(): Promise<string | null> {
    const filePath = await this.pickSavePath("Exportar hosts CSV", "remotessh-hosts.csv");
    if (!filePath) return null;
    const state = this.store.get();
    // Password is deliberately an empty output column; decrypted secrets never enter this path.
    await atomicWrite(filePath, hostsToCsv(state.groups, state.hosts));
    return filePath;
  }

  async template(): Promise<string | null> {
    const filePath = await this.pickSavePath("Salvar modelo CSV", "remotessh-modelo.csv");
    if (!filePath) return null;
    await atomicWrite(filePath, CSV_TEMPLATE);
    return filePath;
  }

  private async pickSavePath(title: string, defaultName: string): Promise<string | null> {
    const owner = this.getWindow();
    const options = {
      title,
      defaultPath: path.join(owner ? process.env.HOME ?? "" : "", defaultName) || defaultName,
      filters: [{ name: "CSV", extensions: ["csv"] }],
    };
    const result = owner ? await dialog.showSaveDialog(owner, options) : await dialog.showSaveDialog(options);
    return result.canceled || !result.filePath ? null : result.filePath;
  }

  async exportLogs(logId?: string): Promise<string | null> {
    const state = this.store.get();
    const selected = logId ? state.logs.filter((log) => log.id === logId) : state.logs;
    if (logId && !selected.length) throw new Error("Log não encontrado.");
    const owner = this.getWindow();
    const options = {
      title: "Exportar logs",
      defaultPath: logId ? `remotessh-${logId}.log` : "remotessh-logs.json",
      filters: [{ name: logId ? "Log de texto" : "JSON", extensions: [logId ? "log" : "json"] }],
    };
    const result = owner ? await dialog.showSaveDialog(owner, options) : await dialog.showSaveDialog(options);
    if (result.canceled || !result.filePath) return null;
    const content = logId
      ? selected.map((log) => `Host: ${log.hostLabel}\nInício: ${log.startedAt}\nFim: ${log.endedAt ?? "em andamento"}\n\n${log.content}`).join("\n")
      : `${JSON.stringify(selected, null, 2)}\n`;
    await atomicWrite(result.filePath, content);
    return result.filePath;
  }
}

