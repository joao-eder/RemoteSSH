import { BrowserWindow, clipboard, ipcMain, type IpcMainInvokeEvent } from "electron";
import type {
  Forwarding, Group, Host, OperationResult, Protocol, Settings, Snippet,
} from "../shared/types";
import { CredentialService } from "./credentials";
import { CsvService } from "./csvService";
import { ForwardingManager } from "./forwarding";
import { HostKeyService } from "./hostKeys";
import { SftpManager } from "./sftp";
import { AppStore, recomputeGroupCounts } from "./store";
import { TerminalManager } from "./terminal";
import { assertRecord, errorMessage, id, now, optionalString, port, requiredString, stringArray } from "./utils";

type Services = {
  store: AppStore;
  credentials: CredentialService;
  csv: CsvService;
  terminal: TerminalManager;
  sftp: SftpManager;
  forwarding: ForwardingManager;
  hostKeys: HostKeyService;
  getWindow: () => BrowserWindow | undefined;
};
const OK: OperationResult = { ok: true };

function changed(input: object, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(input, key);
}

function identifier(value: unknown, name = "ID"): string {
  return requiredString(value, name, 128);
}

function fullGroupPath(state: { groups: Group[] }, group: Group): string {
  const byId = new Map(state.groups.map((item) => [item.id, item]));
  const parts: string[] = [];
  const visited = new Set<string>();
  let current: Group | undefined = group;
  while (current && !visited.has(current.id)) {
    visited.add(current.id);
    parts.unshift(current.name);
    current = current.parentId ? byId.get(current.parentId) : undefined;
  }
  return parts.join("/");
}

function normalizeHost(input: Partial<Host>, current?: Host): Host {
  assertRecord(input, "Host");
  const address = requiredString(input.address ?? current?.address, "Hostname/IP", 4096);
  const protocol = (input.protocol ?? current?.protocol ?? "ssh") as Protocol;
  if (protocol !== "ssh" && protocol !== "telnet") throw new Error("Protocolo inválido; use ssh ou telnet.");
  const timestamp = now();
  const credentialId = changed(input, "credentialId") ? optionalString(input.credentialId, "Credencial", 128) : current?.credentialId;
  const jumpHostId = changed(input, "jumpHostId") ? optionalString(input.jumpHostId, "Jump host", 128) : current?.jumpHostId;
  const startupSnippetId = changed(input, "startupSnippetId") ? optionalString(input.startupSnippetId, "Snippet", 128) : current?.startupSnippetId;
  const groupPath = changed(input, "groupPath")
    ? optionalString(input.groupPath, "Grupo", 2048)?.split("/").map((part) => part.trim()).filter(Boolean).join("/")
    : current?.groupPath;
  return {
    id: current?.id ?? id(),
    label: requiredString(input.label ?? current?.label ?? address, "Nome do host", 256),
    address,
    port: port(input.port, current?.port ?? (protocol === "telnet" ? 23 : 22)),
    protocol,
    username: optionalString(input.username ?? current?.username, "Usuário", 256) ?? "",
    // Legacy algorithms are the default: most field equipment (switches,
    // routers, appliances) does not negotiate the modern ssh2 defaults.
    legacyAlgorithms: changed(input, "legacyAlgorithms") ? Boolean(input.legacyAlgorithms) : current?.legacyAlgorithms ?? true,
    agentForwarding: changed(input, "agentForwarding") ? Boolean(input.agentForwarding) : current?.agentForwarding ?? false,
    telnetPort: changed(input, "telnetPort")
      ? input.telnetPort === undefined || input.telnetPort === null || (input.telnetPort as unknown) === "" ? undefined : port(input.telnetPort)
      : current?.telnetPort,
    backspace: changed(input, "backspace")
      ? input.backspace === "ctrl-h" || input.backspace === "delete" ? input.backspace : "default"
      : current?.backspace ?? "default",
    groupPath,
    tags: input.tags === undefined ? current?.tags ?? [] : stringArray(input.tags),
    credentialId,
    jumpHostId,
    startupSnippetId,
    createdAt: current?.createdAt ?? timestamp,
    updatedAt: timestamp,
  };
}

function normalizeSnippet(input: Partial<Snippet>, current?: Snippet): Snippet {
  assertRecord(input, "Snippet");
  const command = input.command ?? current?.command;
  if (typeof command !== "string" || !command.trim() || command.length > 1024 * 1024) throw new Error("Comando do snippet inválido ou vazio.");
  const description = input.description ?? current?.description ?? "";
  if (typeof description !== "string" || description.length > 4096) throw new Error("Descrição inválida.");
  const timestamp = now();
  return {
    id: current?.id ?? id(),
    label: requiredString(input.label ?? current?.label, "Nome do snippet", 256),
    command, description,
    tags: input.tags === undefined ? current?.tags ?? [] : stringArray(input.tags),
    createdAt: current?.createdAt ?? timestamp, updatedAt: timestamp,
  };
}

function normalizeForwarding(input: Partial<Forwarding>, current?: Forwarding): Forwarding {
  assertRecord(input, "Forwarding");
  const type = input.type ?? current?.type ?? "local";
  if (type !== "local" && type !== "remote" && type !== "dynamic") throw new Error("Tipo de forwarding inválido.");
  const timestamp = now();
  return {
    id: current?.id ?? id(),
    label: requiredString(input.label ?? current?.label, "Nome do forwarding", 256),
    type,
    hostId: requiredString(input.hostId ?? current?.hostId, "Host", 128),
    bindAddress: optionalString(input.bindAddress ?? current?.bindAddress, "Bind address", 256) ?? "127.0.0.1",
    bindPort: port(input.bindPort, current?.bindPort),
    targetAddress: type === "dynamic" ? "" : requiredString(input.targetAddress ?? current?.targetAddress, "Destino", 4096),
    targetPort: type === "dynamic" ? 0 : port(input.targetPort, current?.targetPort),
    createdAt: current?.createdAt ?? timestamp, updatedAt: timestamp,
  };
}

export function registerIpc(services: Services): void {
  const { store, credentials, csv, terminal, sftp, forwarding, hostKeys, getWindow } = services;
  const handle = (channel: string, callback: (event: IpcMainInvokeEvent, payload: unknown) => unknown | Promise<unknown>) => {
    ipcMain.handle(channel, async (event, payload) => {
      try {
        return await callback(event, payload);
      } catch (error) {
        throw new Error(errorMessage(error));
      }
    });
  };
  const owner = (event: IpcMainInvokeEvent) => BrowserWindow.fromWebContents(event.sender) ?? getWindow();

  handle("state:get", () => store.get());
  handle("hosts:upsert", (_event, payload) => {
    const input = payload as Partial<Host>;
    const current = input?.id ? store.get().hosts.find((host) => host.id === input.id) : undefined;
    if (input?.id && !current) throw new Error("Host não encontrado.");
    const host = normalizeHost(input, current);
    const state = store.get();
    if (host.credentialId && !state.credentials.some((item) => item.id === host.credentialId)) throw new Error("Credencial associada não encontrada.");
    if (host.jumpHostId === host.id) throw new Error("Um host não pode ser seu próprio jump host.");
    if (host.jumpHostId && !state.hosts.some((item) => item.id === host.jumpHostId)) throw new Error("Jump host não encontrado.");
    if (host.startupSnippetId && !state.snippets.some((item) => item.id === host.startupSnippetId)) throw new Error("Snippet não encontrado.");
    return store.update((next) => {
      const index = next.hosts.findIndex((item) => item.id === host.id);
      if (index >= 0) next.hosts[index] = host;
      else next.hosts.push(host);
      recomputeGroupCounts(next);
      return host;
    }, true);
  });
  handle("hosts:delete", async (_event, payload) => {
    const hostId = identifier(payload, "ID do host");
    if (store.get().forwardings.some((item) => item.hostId === hostId)) throw new Error("O host possui forwardings; exclua-os primeiro.");
    if (store.get().hosts.some((item) => item.jumpHostId === hostId)) throw new Error("O host é usado como jump host; remova essa associação primeiro.");
    await store.update((state) => {
      const index = state.hosts.findIndex((item) => item.id === hostId);
      if (index < 0) throw new Error("Host não encontrado.");
      state.hosts.splice(index, 1);
      recomputeGroupCounts(state);
    }, true);
    return OK;
  });

  handle("groups:upsert", (_event, payload) => {
    const input = payload as Partial<Group>;
    assertRecord(input, "Grupo");
    const current = input.id ? store.get().groups.find((group) => group.id === input.id) : undefined;
    if (input.id && !current) throw new Error("Grupo não encontrado.");
    const timestampGroup: Group = {
      id: current?.id ?? id(),
      name: requiredString(input.name ?? current?.name, "Nome do grupo", 256),
      parentId: changed(input, "parentId") ? optionalString(input.parentId, "Grupo pai", 128) : current?.parentId,
      hostCount: 0,
    };
    return store.update((state) => {
      const index = state.groups.findIndex((item) => item.id === timestampGroup.id);
      const oldPath = index >= 0 ? fullGroupPath(state, state.groups[index]) : "";
      if (timestampGroup.parentId && !state.groups.some((item) => item.id === timestampGroup.parentId)) throw new Error("Grupo pai não encontrado.");
      if (index >= 0) state.groups[index] = timestampGroup;
      else state.groups.push(timestampGroup);
      let parent = timestampGroup.parentId;
      const visited = new Set([timestampGroup.id]);
      while (parent) {
        if (visited.has(parent)) throw new Error("Ciclo detectado na hierarquia de grupos.");
        visited.add(parent);
        parent = state.groups.find((item) => item.id === parent)?.parentId;
      }
      const newPath = fullGroupPath(state, timestampGroup);
      if (oldPath && oldPath !== newPath) {
        for (const host of state.hosts) {
          if (host.groupPath === oldPath || host.groupPath?.startsWith(`${oldPath}/`)) {
            host.groupPath = `${newPath}${host.groupPath.slice(oldPath.length)}`;
            host.updatedAt = now();
          }
        }
      }
      recomputeGroupCounts(state);
      return timestampGroup;
    }, true);
  });
  handle("groups:delete", async (_event, payload) => {
    const groupId = identifier(payload, "ID do grupo");
    await store.update((state) => {
      const group = state.groups.find((item) => item.id === groupId);
      if (!group) throw new Error("Grupo não encontrado.");
      if (state.groups.some((item) => item.parentId === groupId)) throw new Error("O grupo contém subgrupos; remova-os primeiro.");
      const groupPath = fullGroupPath(state, group).toLocaleLowerCase();
      if (state.hosts.some((host) => host.groupPath?.toLocaleLowerCase() === groupPath || host.groupPath?.toLocaleLowerCase().startsWith(`${groupPath}/`))) {
        throw new Error("O grupo contém hosts; mova-os ou exclua-os primeiro.");
      }
      state.groups = state.groups.filter((item) => item.id !== groupId);
    }, true);
    return OK;
  });

  handle("csv:open", (_event, payload) => csv.open(payload));
  handle("csv:save", () => csv.save());
  handle("csv:export", () => csv.export());
  handle("csv:template", () => csv.template());
  handle("credentials:upsert", (_event, payload) => credentials.upsert(payload as never));
  handle("credentials:generate", (_event, payload) => credentials.generate(payload as never));
  handle("credentials:importFile", (_event, payload) => credentials.importFile(payload as never));
  handle("credentials:delete", async (_event, payload) => { await credentials.delete(payload); return OK; });

  handle("snippets:upsert", (_event, payload) => {
    const input = payload as Partial<Snippet>;
    const current = input?.id ? store.get().snippets.find((snippet) => snippet.id === input.id) : undefined;
    if (input?.id && !current) throw new Error("Snippet não encontrado.");
    const snippet = normalizeSnippet(input, current);
    return store.update((state) => {
      const index = state.snippets.findIndex((item) => item.id === snippet.id);
      if (index >= 0) state.snippets[index] = snippet;
      else state.snippets.push(snippet);
      return snippet;
    });
  });
  handle("snippets:delete", async (_event, payload) => {
    const snippetId = identifier(payload, "ID do snippet");
    await store.update((state) => {
      if (!state.snippets.some((item) => item.id === snippetId)) throw new Error("Snippet não encontrado.");
      state.snippets = state.snippets.filter((item) => item.id !== snippetId);
      for (const host of state.hosts) if (host.startupSnippetId === snippetId) host.startupSnippetId = undefined;
    });
    return OK;
  });

  handle("forwardings:upsert", (_event, payload) => {
    const input = payload as Partial<Forwarding>;
    const current = input?.id ? store.get().forwardings.find((item) => item.id === input.id) : undefined;
    if (input?.id && !current) throw new Error("Forwarding não encontrado.");
    const value = normalizeForwarding(input, current);
    const host = store.get().hosts.find((item) => item.id === value.hostId);
    if (!host || host.protocol !== "ssh") throw new Error("Forwarding exige um host SSH válido.");
    return store.update((state) => {
      const index = state.forwardings.findIndex((item) => item.id === value.id);
      if (index >= 0) state.forwardings[index] = value;
      else state.forwardings.push(value);
      return value;
    });
  });
  handle("forwardings:delete", async (_event, payload) => {
    const forwardingId = identifier(payload, "ID do forwarding");
    await forwarding.stop(forwardingId);
    await store.update((state) => {
      const index = state.forwardings.findIndex((item) => item.id === forwardingId);
      if (index < 0) throw new Error("Forwarding não encontrado.");
      state.forwardings.splice(index, 1);
    });
    return OK;
  });
  handle("forwardings:start", (_event, payload) => forwarding.start(identifier(payload, "ID do forwarding")));
  handle("forwardings:stop", (_event, payload) => forwarding.stop(identifier(payload, "ID do forwarding")));
  handle("forwardings:status", () => forwarding.status());

  handle("knownHosts:delete", async (_event, payload) => { await hostKeys.delete(payload); return OK; });
  handle("knownHosts:import", () => hostKeys.importFiles(getWindow));
  handle("logs:toggleSaved", (_event, payload) => {
    const logId = identifier(payload, "ID do log");
    return store.update((state) => {
      const log = state.logs.find((item) => item.id === logId);
      if (!log) throw new Error("Log não encontrado.");
      log.saved = !log.saved;
      return log;
    });
  });
  handle("logs:delete", async (_event, payload) => {
    const logId = identifier(payload, "ID do log");
    await store.flushLogs();
    await store.update((state) => {
      const index = state.logs.findIndex((item) => item.id === logId);
      if (index < 0) throw new Error("Log não encontrado.");
      state.logs.splice(index, 1);
    });
    return OK;
  });
  handle("logs:clear", async () => { await store.flushLogs(); await store.update((state) => { state.logs = []; }); return OK; });
  handle("logs:export", async (_event, payload) => {
    await store.flushLogs();
    return csv.exportLogs(payload === undefined ? undefined : identifier(payload, "ID do log"));
  });
  handle("settings:update", (_event, payload) => {
    const input = payload as Partial<Settings>;
    assertRecord(input, "Configurações");
    return store.update((state) => {
      const next = { ...state.settings };
      if (input.terminalFontSize !== undefined) {
        if (!Number.isFinite(input.terminalFontSize) || input.terminalFontSize < 6 || input.terminalFontSize > 72) throw new Error("Tamanho de fonte inválido.");
        next.terminalFontSize = input.terminalFontSize;
      }
      if (input.terminalFontFamily !== undefined) next.terminalFontFamily = requiredString(input.terminalFontFamily, "Fonte", 512);
      if (input.terminalScrollback !== undefined) {
        if (!Number.isInteger(input.terminalScrollback) || input.terminalScrollback < 100 || input.terminalScrollback > 1_000_000) throw new Error("Scrollback inválido.");
        next.terminalScrollback = input.terminalScrollback;
      }
      for (const key of ["confirmOnClose", "logSessions"] as const) {
        if (input[key] !== undefined) {
          if (typeof input[key] !== "boolean") throw new Error(`${key} deve ser booleano.`);
          next[key] = input[key];
        }
      }
      if (input.language !== undefined) {
        if (input.language !== "en" && input.language !== "pt-BR") throw new Error("Idioma inválido.");
        next.language = input.language;
      }
      state.settings = next;
      return next;
    });
  });

  handle("terminal:open", (_event, payload) => terminal.open(payload as never));
  handle("terminal:write", async (_event, payload) => { await terminal.write(payload); return OK; });
  handle("terminal:resize", (_event, payload) => { terminal.resize(payload); return OK; });
  handle("terminal:close", async (_event, payload) => { await terminal.close(payload); return OK; });
  handle("serial:ports", () => terminal.listSerialPorts());
  handle("sftp:open", (_event, payload) => sftp.open(payload));
  handle("sftp:list", (_event, payload) => sftp.list(payload as never));
  handle("sftp:mkdir", (_event, payload) => sftp.mkdir(payload as never));
  handle("sftp:delete", (_event, payload) => sftp.remove(payload as never));
  handle("sftp:rename", (_event, payload) => sftp.rename(payload));
  handle("sftp:upload", (_event, payload) => sftp.upload(payload));
  handle("sftp:download", (_event, payload) => sftp.download(payload));
  handle("sftp:close", (_event, payload) => sftp.close(payload));
  handle("hostKey:decision", async (_event, payload) => { await hostKeys.decision(payload); return OK; });

  handle("window:minimize", (event) => { owner(event)?.minimize(); return OK; });
  handle("window:maximize", (event) => {
    const window = owner(event);
    if (!window) throw new Error("Janela não encontrada.");
    if (window.isMaximized()) window.unmaximize();
    else window.maximize();
    return window.isMaximized();
  });
  handle("window:close", (event) => {
    const window = owner(event);
    if (window) setImmediate(() => window.close());
    return OK;
  });
  handle("clipboard:read", () => clipboard.readText());
  handle("clipboard:write", (_event, payload) => {
    if (typeof payload !== "string" || payload.length > 10 * 1024 * 1024) throw new Error("Texto de clipboard inválido ou grande demais.");
    clipboard.writeText(payload);
    return OK;
  });
  handle("view:reload", (event) => { setImmediate(() => event.sender.reload()); return OK; });
  handle("view:toggle-fullscreen", (event) => {
    const window = owner(event);
    if (!window) throw new Error("Janela não encontrada.");
    window.setFullScreen(!window.isFullScreen());
    return window.isFullScreen();
  });
  const zoom = (event: IpcMainInvokeEvent, delta: number | "reset") => {
    const level = delta === "reset" ? 0 : Math.max(-5, Math.min(5, event.sender.zoomLevel + delta));
    event.sender.zoomLevel = level;
    return level;
  };
  handle("view:zoom-in", (event) => zoom(event, 0.5));
  handle("view:zoom-out", (event) => zoom(event, -0.5));
  handle("view:zoom-reset", (event) => zoom(event, "reset"));

  // Edit operations act on the focused element (input, textarea or xterm) via webContents.
  handle("edit:copy", (event) => { event.sender.copy(); return OK; });
  handle("edit:cut", (event) => { event.sender.cut(); return OK; });
  handle("edit:paste", (event) => { event.sender.paste(); return OK; });
  handle("edit:select-all", (event) => { event.sender.selectAll(); return OK; });
}
