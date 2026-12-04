/**
 * Test double of the preload bridge (`window.remoteSSH`). It mimics the backend's
 * observable behaviour — upsert merges and returns the record, deletes remove it,
 * state.get returns the current snapshot — and records every call so tests can
 * assert exact IPC payloads.
 */
import { vi } from "vitest";
import { EMPTY_STATE, type AppState, type Credential, type Host, type TerminalInfo, type TerminalOpenInput } from "../../../shared/types";

type Call = { channel: string; payload: unknown };

export type BridgeMock = {
  /** mutable backend state, mirrored by state.get() */
  state: AppState;
  /** every channel invocation, in order */
  calls: Call[];
  /** replaces backend state (simulate a loaded file / another writer) */
  set(patch: Partial<AppState>): void;
  /** pushes state:changed to every subscriber (backend event) */
  emitState(): void;
  /** pushes terminal:data to subscribers (terminalStore) */
  emitTerminalData(event: { sessionId: string; data: string }): void;
  /** pushes terminal:status to subscribers (terminalStore) */
  emitTerminalStatus(event: { sessionId: string; status: "connecting" | "connected" | "closed" | "error"; message?: string }): void;
  callsOf(channel: string): Call[];
  lastCall(channel: string): Call | undefined;
};

const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
const wait = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

// Shared across installBridge() calls on purpose: the real preload bridge is a
// single instance per renderer, so event subscribers survive a mock replacement
// between tests (otherwise initializeTerminalStore's one-time registration
// would keep listening to a bridge that no longer exists).
const stateListeners = new Set<(state: AppState) => void>();
const dataListeners = new Set<(event: { sessionId: string; data: string }) => void>();
const statusListeners = new Set<(event: { sessionId: string; status: string; message?: string }) => void>();

export function installBridge(initial?: Partial<AppState>): BridgeMock {
  const bridge = {
    state: clone({ ...EMPTY_STATE, ...initial }),
    calls: [] as Call[],
  };
  let terminalSeq = 0;

  const record = (channel: string, payload: unknown) => bridge.calls.push({ channel, payload });
  const ok = (channel: string, payload: unknown) => {
    record(channel, payload);
    return Promise.resolve({ ok: true });
  };

  const api = {
    state: { get: () => clone(bridge.state) as never },
    hosts: {
      upsert: vi.fn((input: Record<string, unknown>) => {
        record("hosts:upsert", input);
        const stamp = new Date().toISOString();
        const current = bridge.state.hosts.find((item) => item.id === input.id);
        const id = (input.id as string | undefined) ?? current?.id ?? `h-${bridge.state.hosts.length + 1}-${Date.now().toString(36)}`;
        const host = { ...current, ...input, id, createdAt: current?.createdAt ?? stamp, updatedAt: stamp } as unknown as Host;
        bridge.state.hosts = current
          ? bridge.state.hosts.map((item) => (item.id === id ? host : item))
          : [...bridge.state.hosts, host];
        return wait().then(() => clone(host));
      }),
      delete: vi.fn((id: string) => {
        record("hosts:delete", { id });
        bridge.state.hosts = bridge.state.hosts.filter((item) => item.id !== id);
        return wait();
      }),
    },
    groups: {
      upsert: vi.fn((input: Record<string, unknown>) => {
        record("groups:upsert", input);
        const group = { id: (input.id as string) ?? `g-${bridge.state.groups.length + 1}`, name: (input.name as string) ?? "", hostCount: 0 };
        return wait().then(() => clone(group));
      }),
      delete: (id: string) => ok("groups:delete", { id }),
    },
    csv: {
      open: (input: unknown) => ok("csv:open", input),
      save: () => ok("csv:save", undefined),
      export: () => ok("csv:export", undefined),
      template: () => ok("csv:template", undefined),
    },
    credentials: {
      upsert: vi.fn((input: Record<string, unknown>) => {
        record("credentials:upsert", input);
        const stamp = new Date().toISOString();
        const existing = typeof input.id === "string" ? bridge.state.credentials.find((item) => item.id === input.id) : undefined;
        const credential = {
          ...(existing ?? { id: `c-${bridge.state.credentials.length + 1}-${Date.now().toString(36)}`, createdAt: stamp, hasPassphrase: false }),
          type: input.type as Credential["type"],
          label: (input.label as string) ?? "",
          username: input.username as string | undefined,
          hasPassphrase: input.type === "key" ? Boolean(input.passphrase) : Boolean(input.password),
          updatedAt: stamp,
        } as unknown as Credential;
        bridge.state.credentials = existing
          ? bridge.state.credentials.map((item) => (item.id === existing.id ? credential : item))
          : [...bridge.state.credentials, credential];
        return wait().then(() => clone(credential));
      }),
      generate: vi.fn(() => Promise.resolve({})),
      delete: vi.fn((id: string) => {
        record("credentials:delete", { id });
        bridge.state.credentials = bridge.state.credentials.filter((item) => item.id !== id);
        return wait();
      }),
    },
    snippets: {
      upsert: vi.fn((input: Record<string, unknown>) => {
        record("snippets:upsert", input);
        return wait().then(() => ({ id: "s1", ...input, tags: [] }));
      }),
      delete: (id: string) => ok("snippets:delete", { id }),
    },
    forwardings: {
      upsert: vi.fn((input: Record<string, unknown>) => {
        record("forwardings:upsert", input);
        return wait().then(() => ({ id: "f1", ...input }));
      }),
      delete: (id: string) => ok("forwardings:delete", { id }),
      start: (id: string) => ok("forwardings:start", { id }),
      stop: (id: string) => ok("forwardings:stop", { id }),
      status: () => Promise.resolve([] as string[]),
    },
    knownHosts: {
      delete: (id: string) => ok("knownHosts:delete", { id }),
      import: () => ok("knownHosts:import", undefined),
    },
    logs: {
      toggleSaved: vi.fn((id: string) => ok("logs:toggleSaved", { id })),
      delete: (id: string) => ok("logs:delete", { id }),
      clear: () => ok("logs:clear", undefined),
      export: (id?: string) => ok("logs:export", { id }),
    },
    settings: { update: (input: unknown) => ok("settings:update", input) },
    terminal: {
      open: vi.fn((input: TerminalOpenInput) => {
        record("terminal:open", input);
        terminalSeq += 1;
        const info: TerminalInfo = {
          id: `t-${terminalSeq}-${Date.now().toString(36)}`,
          kind: input.kind,
          title: input.hostId ?? input.target ?? "sessão",
          status: "connecting",
          hostId: input.hostId,
        };
        return wait().then(() => clone(info));
      }),
      write: (input: unknown) => ok("terminal:write", input),
      resize: (input: unknown) => ok("terminal:resize", input),
      close: (sessionId: string) => ok("terminal:close", { sessionId }),
    },
    serial: { list: () => Promise.resolve(["/dev/ttyUSB0"]) },
    sftp: {
      open: vi.fn((input: { sessionId: string }) => ok("sftp:open", input)),
      list: () => Promise.resolve([]),
      mkdir: (input: unknown) => ok("sftp:mkdir", input),
      delete: (input: unknown) => ok("sftp:delete", input),
      rename: (input: unknown) => ok("sftp:rename", input),
      upload: () => Promise.resolve(null),
      download: () => Promise.resolve(null),
      close: (sessionId: string) => ok("sftp:close", { sessionId }),
    },
    hostKey: { decision: (input: unknown) => ok("hostKey:decision", input) },
    window: {
      minimize: () => ok("window:minimize", undefined),
      maximize: () => Promise.resolve(true),
      close: () => ok("window:close", undefined),
    },
    edit: {
      copy: () => ok("edit:copy", undefined),
      cut: () => ok("edit:cut", undefined),
      paste: () => ok("edit:paste", undefined),
      selectAll: () => ok("edit:select-all", undefined),
    },
    view: {
      reload: () => ok("view:reload", undefined),
      toggleFullscreen: () => Promise.resolve(true),
      zoomIn: () => Promise.resolve(1.1),
      zoomOut: () => Promise.resolve(0.9),
      zoomReset: () => Promise.resolve(1),
    },
    events: {
      stateChanged: vi.fn((callback: (state: AppState) => void) => {
        stateListeners.add(callback);
        return () => stateListeners.delete(callback);
      }),
      terminalData: vi.fn((callback: (event: { sessionId: string; data: string }) => void) => {
        dataListeners.add(callback);
        return () => dataListeners.delete(callback);
      }),
      terminalStatus: vi.fn((callback: (event: { sessionId: string; status: string; message?: string }) => void) => {
        statusListeners.add(callback);
        return () => statusListeners.delete(callback);
      }),
      hostKeyVerify: () => () => undefined,
      forwardingStatus: () => () => undefined,
    },
  };
  window.remoteSSH = api as never;

  return {
    get state() {
      return bridge.state;
    },
    calls: bridge.calls,
    set(patch: Partial<AppState>) {
      bridge.state = { ...bridge.state, ...patch };
    },
    emitState() {
      const snapshot = clone(bridge.state);
      stateListeners.forEach((listener) => listener(snapshot));
    },
    emitTerminalData(event: { sessionId: string; data: string }) {
      const copy = clone(event);
      dataListeners.forEach((listener) => listener(copy));
    },
    emitTerminalStatus(event: { sessionId: string; status: "connecting" | "connected" | "closed" | "error"; message?: string }) {
      const copy = clone(event);
      statusListeners.forEach((listener) => listener(copy));
    },
    callsOf(channel: string) {
      return bridge.calls.filter((call) => call.channel === channel);
    },
    lastCall(channel: string) {
      return bridge.calls.filter((call) => call.channel === channel).at(-1);
    },
  };
}
