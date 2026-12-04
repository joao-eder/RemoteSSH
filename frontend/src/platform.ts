import type {
  AppState, Credential, CredentialInput, Forwarding, Group, Host, HostKeyEvent,
  ForwardingStatusEvent, SessionLog, Settings, Snippet, SftpEntry, TerminalDataEvent,
  TerminalInfo, TerminalOpenInput, TerminalStatusEvent,
} from "../../shared/types";

export type EventMap = {
  "state:changed": AppState;
  "terminal:data": TerminalDataEvent;
  "terminal:status": TerminalStatusEvent;
  "hostKey:verify": HostKeyEvent;
  "forwarding:status": ForwardingStatusEvent;
};

type Unsubscribe = () => void;

/**
 * Structural view of the frozen preload API (`window.remoteSSH`).
 * The bridge exposes NO generic invoke; each channel maps to a typed namespace,
 * so unknown channels fail here instead of reaching the privileged process.
 */
type RemoteSSHBridge = {
  state: { get(): Promise<AppState> };
  hosts: { upsert(input: Partial<Host>): Promise<Host>; delete(id: string): Promise<unknown> };
  groups: { upsert(input: Partial<Group>): Promise<Group>; delete(id: string): Promise<unknown> };
  csv: {
    open(input: { mode: "open" | "import" }): Promise<unknown>;
    save(): Promise<unknown>;
    export(): Promise<unknown>;
    template(): Promise<unknown>;
  };
  credentials: {
    upsert(input: CredentialInput): Promise<Credential>;
    generate(input: unknown): Promise<Credential>;
    delete(id: string): Promise<unknown>;
  };
  snippets: { upsert(input: Partial<Snippet>): Promise<Snippet>; delete(id: string): Promise<unknown> };
  forwardings: {
    upsert(input: Partial<Forwarding>): Promise<Forwarding>;
    delete(id: string): Promise<unknown>;
    start(id: string): Promise<unknown>;
    stop(id: string): Promise<unknown>;
    status(): Promise<string[]>;
  };
  knownHosts: { delete(id: string): Promise<unknown>; import(): Promise<unknown> };
  logs: {
    toggleSaved(id: string): Promise<SessionLog>;
    delete(id: string): Promise<unknown>;
    clear(): Promise<unknown>;
    export(id?: string): Promise<unknown>;
  };
  settings: { update(input: Partial<Settings>): Promise<unknown> };
  terminal: {
    open(input: TerminalOpenInput): Promise<TerminalInfo>;
    write(input: { sessionId: string; data: string }): Promise<unknown>;
    resize(input: { sessionId: string; cols: number; rows: number }): Promise<unknown>;
    close(sessionId: string): Promise<unknown>;
  };
  serial: { list(): Promise<string[]> };
  sftp: {
    open(input: { sessionId: string }): Promise<{ sessionId: string }>;
    list(input: { sessionId: string; path: string }): Promise<SftpEntry[]>;
    mkdir(input: { sessionId: string; path: string }): Promise<unknown>;
    delete(input: { sessionId: string; path: string }): Promise<unknown>;
    rename(input: { sessionId: string; oldPath: string; newPath: string }): Promise<unknown>;
    upload(input: { sessionId: string; remotePath: string }): Promise<string[] | null>;
    download(input: { sessionId: string; remotePath: string }): Promise<string | null>;
    close(sessionId: string): Promise<unknown>;
  };
  hostKey: { decision(input: { requestId: string; trust: boolean }): Promise<unknown> };
  window: {
    minimize(): Promise<unknown>;
    maximize(): Promise<boolean>;
    close(): Promise<unknown>;
  };
  edit: { copy(): Promise<unknown>; cut(): Promise<unknown>; paste(): Promise<unknown>; selectAll(): Promise<unknown> };
  view: {
    reload(): Promise<unknown>;
    toggleFullscreen(): Promise<boolean>;
    zoomIn(): Promise<number>;
    zoomOut(): Promise<number>;
    zoomReset(): Promise<number>;
  };
  events: {
    stateChanged(callback: (state: AppState) => void): Unsubscribe;
    terminalData(callback: (event: TerminalDataEvent) => void): Unsubscribe;
    terminalStatus(callback: (event: TerminalStatusEvent) => void): Unsubscribe;
    hostKeyVerify(callback: (event: HostKeyEvent) => void): Unsubscribe;
    forwardingStatus(callback: (event: ForwardingStatusEvent) => void): Unsubscribe;
  };
};

declare global {
  interface Window { remoteSSH?: RemoteSSHBridge }
}

export const isDesktop = () => Boolean(window.remoteSSH);

function bridge(): RemoteSSHBridge {
  if (!window.remoteSSH) {
    throw new Error("Este recurso exige o aplicativo desktop RemoteSSH. Execute npm run dev na raiz do projeto.");
  }
  return window.remoteSSH;
}

function argument(value: unknown, name: string): string {
  if (typeof value !== "string" || !value) throw new Error(`Canal IPC chamado sem ${name}.`);
  return value;
}

async function call(channel: string, payload: unknown): Promise<unknown> {
  const api = bridge();
  const p = (payload ?? {}) as Record<string, unknown>;
  switch (channel) {
    case "state:get": return api.state.get();
    case "hosts:upsert": return api.hosts.upsert(payload as Partial<Host>);
    case "hosts:delete": return api.hosts.delete(argument(p.id, "id do host"));
    case "groups:upsert": return api.groups.upsert(payload as Partial<Group>);
    case "groups:delete": return api.groups.delete(argument(p.id, "id do grupo"));
    case "csv:open": return api.csv.open(payload as { mode: "open" | "import" });
    case "csv:save": return api.csv.save();
    case "csv:export": return api.csv.export();
    case "csv:template": return api.csv.template();
    case "credentials:upsert": return api.credentials.upsert(payload as CredentialInput);
    case "credentials:generate": return api.credentials.generate(payload);
    case "credentials:delete": return api.credentials.delete(argument(p.id, "id da credencial"));
    case "snippets:upsert": return api.snippets.upsert(payload as Partial<Snippet>);
    case "snippets:delete": return api.snippets.delete(argument(p.id, "id do snippet"));
    case "forwardings:upsert": return api.forwardings.upsert(payload as Partial<Forwarding>);
    case "forwardings:delete": return api.forwardings.delete(argument(p.id, "id do forwarding"));
    case "forwardings:start": return api.forwardings.start(argument(p.id, "id do forwarding"));
    case "forwardings:stop": return api.forwardings.stop(argument(p.id, "id do forwarding"));
    case "forwardings:status": return api.forwardings.status();
    case "knownHosts:import": return api.knownHosts.import();
    case "knownHosts:delete": return api.knownHosts.delete(argument(p.id, "id do known host"));
    case "logs:toggleSaved": return api.logs.toggleSaved(argument(p.id, "id do log"));
    case "logs:delete": return api.logs.delete(argument(p.id, "id do log"));
    case "logs:clear": return api.logs.clear();
    case "logs:export": return api.logs.export(typeof p.id === "string" ? p.id : undefined);
    case "settings:update": return api.settings.update(payload as Partial<Settings>);
    case "terminal:open": return api.terminal.open(payload as TerminalOpenInput);
    case "terminal:write": return api.terminal.write(payload as { sessionId: string; data: string });
    case "terminal:resize": return api.terminal.resize(payload as { sessionId: string; cols: number; rows: number });
    case "terminal:close": return api.terminal.close(argument(p.sessionId, "id da sessão"));
    case "serial:ports": return api.serial.list();
    case "sftp:open": return api.sftp.open({ sessionId: argument(p.sessionId, "id da sessão SSH") });
    case "sftp:list": return api.sftp.list(payload as { sessionId: string; path: string });
    case "sftp:mkdir": return api.sftp.mkdir(payload as { sessionId: string; path: string });
    case "sftp:delete": return api.sftp.delete(payload as { sessionId: string; path: string });
    case "sftp:rename": return api.sftp.rename(payload as { sessionId: string; oldPath: string; newPath: string });
    case "sftp:upload": return api.sftp.upload(payload as { sessionId: string; remotePath: string });
    case "sftp:download":
      return api.sftp.download({
        sessionId: argument(p.sessionId, "id da sessão SFTP"),
        remotePath: argument(p.remotePath, "caminho remoto"),
      });
    case "sftp:close": return api.sftp.close(argument(p.sessionId, "id da sessão SFTP"));
    case "hostKey:decision": return api.hostKey.decision(payload as { requestId: string; trust: boolean });
    case "window:minimize": return api.window.minimize();
    case "window:maximize": return api.window.maximize();
    case "window:close": return api.window.close();
    case "edit:copy": return api.edit.copy();
    case "edit:cut": return api.edit.cut();
    case "edit:paste": return api.edit.paste();
    case "edit:select-all": return api.edit.selectAll();
    case "view:reload": return api.view.reload();
    case "view:toggle-fullscreen": return api.view.toggleFullscreen();
    case "view:zoom-in": return api.view.zoomIn();
    case "view:zoom-out": return api.view.zoomOut();
    case "view:reset-zoom": return api.view.zoomReset();
    default: throw new Error(`Canal IPC não suportado: ${channel}`);
  }
}

/** The only renderer-side entry point to the privileged Electron process. */
export async function invoke<T = unknown>(channel: string, payload?: unknown): Promise<T> {
  try {
    return await call(channel, payload) as T;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(message.replace(/^Error invoking remote method '[^']+': (?:Error: )?/, ""));
  }
}

export function onEvent<K extends keyof EventMap>(channel: K, listener: (value: EventMap[K]) => void): Unsubscribe {
  const events = window.remoteSSH?.events;
  if (!events) return () => {};
  switch (channel) {
    case "state:changed": return events.stateChanged(listener as (state: AppState) => void);
    case "terminal:data": return events.terminalData(listener as (event: TerminalDataEvent) => void);
    case "terminal:status": return events.terminalStatus(listener as (event: TerminalStatusEvent) => void);
    case "hostKey:verify": return events.hostKeyVerify(listener as (event: HostKeyEvent) => void);
    case "forwarding:status": return events.forwardingStatus(listener as (event: ForwardingStatusEvent) => void);
    default: return () => {};
  }
}
