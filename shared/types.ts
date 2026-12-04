export type Protocol = "ssh" | "telnet";
export type ViewMode = "grid" | "list";

export type Group = {
  id: string;
  name: string;
  parentId?: string;
  hostCount: number;
};

export type Host = {
  id: string;
  label: string;
  address: string;
  port: number;
  protocol: Protocol;
  username: string;
  groupPath?: string;
  tags: string[];
  credentialId?: string;
  jumpHostId?: string;
  startupSnippetId?: string;
  /** Enables legacy SSH algorithms (old network equipment). Defaults to true when absent. */
  legacyAlgorithms?: boolean;
  /** Requests SSH agent forwarding after connecting. */
  agentForwarding?: boolean;
  /** Optional Telnet port ("Add Telnet"); Telnet sessions connect through it. */
  telnetPort?: number;
  /** Backspace byte sent to the server. Default keeps the terminal standard (DEL). */
  backspace?: "default" | "ctrl-h" | "delete";
  createdAt: string;
  updatedAt: string;
};

export type Credential = {
  id: string;
  type: "password" | "key";
  label: string;
  username?: string;
  publicKey?: string;
  fingerprint?: string;
  hasPassphrase: boolean;
  createdAt: string;
  updatedAt: string;
};

export type CredentialInput = {
  id?: string;
  type: "password" | "key";
  label: string;
  username?: string;
  password?: string;
  privateKey?: string;
  passphrase?: string;
};

export type Snippet = {
  id: string;
  label: string;
  command: string;
  description: string;
  tags: string[];
  createdAt: string;
  updatedAt: string;
};

export type ForwardingType = "local" | "remote" | "dynamic";
export type ForwardingStatusEvent = { id: string; active: boolean; message?: string };
export type Forwarding = {
  id: string;
  label: string;
  type: ForwardingType;
  hostId: string;
  bindAddress: string;
  bindPort: number;
  targetAddress: string;
  targetPort: number;
  createdAt: string;
  updatedAt: string;
};

export type KnownHost = {
  id: string;
  hostname: string;
  port: number;
  keyType: string;
  publicKey: string;
  fingerprint: string;
  createdAt: string;
};

export type SessionLog = {
  id: string;
  hostId?: string;
  hostLabel: string;
  hostDetails: string;
  startedAt: string;
  endedAt?: string;
  saved: boolean;
  content: string;
};

export type Settings = {
  terminalFontSize: number;
  terminalFontFamily: string;
  terminalScrollback: number;
  confirmOnClose: boolean;
  logSessions: boolean;
  language: "en" | "pt-BR";
};

export type AppState = {
  version: 1;
  groups: Group[];
  hosts: Host[];
  credentials: Credential[];
  snippets: Snippet[];
  forwardings: Forwarding[];
  knownHosts: KnownHost[];
  logs: SessionLog[];
  settings: Settings;
  hostsFilePath?: string;
  dirty: boolean;
};

export type TerminalKind = "ssh" | "local" | "telnet" | "serial";
export type SerialFlowControl = "none" | "hardware" | "software";
export type SerialOpenOptions = {
  path: string;
  baudRate: number;
  dataBits?: 5 | 6 | 7 | 8;
  parity?: "none" | "even" | "odd";
  stopBits?: 1 | 2;
  flowControl?: SerialFlowControl;
};
export type TerminalOpenInput = {
  kind: TerminalKind;
  hostId?: string;
  target?: string;
  serial?: SerialOpenOptions;
};
export type TerminalInfo = {
  id: string;
  kind: TerminalKind;
  title: string;
  status: "connecting" | "connected" | "closed" | "error";
  hostId?: string;
};
export type TerminalDataEvent = { sessionId: string; data: string };
export type TerminalStatusEvent = { sessionId: string; status: TerminalInfo["status"]; message?: string };

export type HostKeyEvent = {
  requestId: string;
  hostname: string;
  port: number;
  fingerprint: string;
  keyType: string;
  publicKey: string;
  changed: boolean;
};

export type SftpEntry = {
  name: string;
  path: string;
  type: "file" | "directory" | "symlink" | "other";
  size: number;
  modifiedAt: number;
  permissions: number;
};
export type SftpListInput = { sessionId: string; path: string };

export type OperationResult = { ok: true } | { ok: false; error: string };

export const DEFAULT_SETTINGS: Settings = {
  terminalFontSize: 14,
  terminalFontFamily: "'DejaVu Sans Mono', 'Liberation Mono', monospace",
  terminalScrollback: 10000,
  confirmOnClose: true,
  logSessions: true,
  language: "en",
};

export const EMPTY_STATE: AppState = {
  version: 1,
  groups: [],
  hosts: [],
  credentials: [],
  snippets: [],
  forwardings: [],
  knownHosts: [],
  logs: [],
  settings: DEFAULT_SETTINGS,
  dirty: false,
};
