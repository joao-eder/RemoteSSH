import type {
  AppState, Credential, CredentialInput, Forwarding, Group, Host, HostKeyEvent,
  OperationResult, SessionLog, Settings, Snippet, TerminalDataEvent, TerminalInfo,
  TerminalOpenInput, TerminalStatusEvent, SftpEntry,
} from "../shared/types";
import type { GenerateCredentialInput } from "./credentials";
import type { CsvOpenResult } from "./csvService";

export type ForwardingStatusEvent = { id: string; active: boolean; message?: string };
export type Unsubscribe = () => void;

export interface RemoteSSHApi {
  state: { get(): Promise<AppState> };
  hosts: {
    upsert(input: Partial<Host>): Promise<Host>;
    delete(id: string): Promise<OperationResult>;
  };
  groups: {
    upsert(input: Partial<Group>): Promise<Group>;
    delete(id: string): Promise<OperationResult>;
  };
  csv: {
    open(input: { mode: "open" | "import" }): Promise<CsvOpenResult | null>;
    save(): Promise<string | null>;
    export(): Promise<string | null>;
    template(): Promise<string | null>;
  };
  credentials: {
    upsert(input: CredentialInput): Promise<Credential>;
    generate(input: GenerateCredentialInput): Promise<Credential>;
    importFile(input?: { label?: string; username?: string; passphrase?: string }): Promise<Credential | null>;
    delete(id: string): Promise<OperationResult>;
  };
  snippets: {
    upsert(input: Partial<Snippet>): Promise<Snippet>;
    delete(id: string): Promise<OperationResult>;
  };
  forwardings: {
    upsert(input: Partial<Forwarding>): Promise<Forwarding>;
    delete(id: string): Promise<OperationResult>;
    start(id: string): Promise<OperationResult>;
    stop(id: string): Promise<OperationResult>;
    status(): Promise<string[]>;
  };
  knownHosts: {
    delete(id: string): Promise<OperationResult>;
    import(): Promise<{ imported: number; skipped: number } | null>;
  };
  logs: {
    toggleSaved(id: string): Promise<SessionLog>;
    delete(id: string): Promise<OperationResult>;
    clear(): Promise<OperationResult>;
    export(id?: string): Promise<string | null>;
  };
  settings: { update(input: Partial<Settings>): Promise<Settings> };
  terminal: {
    open(input: TerminalOpenInput): Promise<TerminalInfo>;
    write(input: { sessionId: string; data: string }): Promise<OperationResult>;
    resize(input: { sessionId: string; cols: number; rows: number }): Promise<OperationResult>;
    close(sessionId: string): Promise<OperationResult>;
  };
  serial: { list(): Promise<string[]> };
  sftp: {
    open(input: { sessionId: string }): Promise<{ sessionId: string }>;
    list(input: { sessionId: string; path: string }): Promise<SftpEntry[]>;
    mkdir(input: { sessionId: string; path: string }): Promise<OperationResult>;
    delete(input: { sessionId: string; path: string }): Promise<OperationResult>;
    rename(input: { sessionId: string; oldPath: string; newPath: string }): Promise<OperationResult>;
    upload(input: { sessionId: string; remotePath: string }): Promise<string[] | null>;
    download(input: { sessionId: string; remotePath: string }): Promise<string | null>;
    close(sessionId: string): Promise<OperationResult>;
  };
  hostKey: { decision(input: { requestId: string; trust: boolean }): Promise<OperationResult> };
  edit: {
    copy(): Promise<OperationResult>;
    cut(): Promise<OperationResult>;
    paste(): Promise<OperationResult>;
    selectAll(): Promise<OperationResult>;
  };
  window: {
    minimize(): Promise<OperationResult>;
    maximize(): Promise<boolean>;
    close(): Promise<OperationResult>;
  };
  clipboard: { read(): Promise<string>; write(text: string): Promise<OperationResult> };
  view: {
    reload(): Promise<OperationResult>;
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
}
