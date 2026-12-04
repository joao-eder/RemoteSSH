import { useSyncExternalStore } from "react";
import type { TerminalDataEvent, TerminalInfo, TerminalOpenInput } from "../../../shared/types";
import { invoke, onEvent } from "../platform";
import { toast } from "../components/Toast";

const MAX_BUFFER = 2_000_000;
let terminals: TerminalInfo[] = [];
let activeId = "";
let view: "hosts" | "terminal" | "sftp" | "settings" | "serial" = "hosts";
/** Serial tab before connecting (settings form); there is at most one. */
let pendingSerial: string | null = null;
let sftp: { sessionId: string; hostId: string; title: string; initialPath?: string } | null = null;
const buffers = new Map<string, string>();
const unread = new Set<string>();
const listeners = new Set<() => void>();
const dataListeners = new Set<(event: TerminalDataEvent) => void>();
let initialized = false;

type WorkspaceView = "hosts" | "terminal" | "sftp" | "settings" | "serial";
type SftpSession = { sessionId: string; hostId: string; title: string; initialPath?: string } | null;
type TerminalSnapshot = {
  terminals: TerminalInfo[];
  activeId: string;
  view: WorkspaceView;
  sftp: SftpSession;
  pendingSerial: string | null;
  unread: string[];
};
let snapshot: TerminalSnapshot = { terminals, activeId, view, sftp, pendingSerial, unread: [] };
function emit() {
  snapshot = { terminals, activeId, view, sftp, pendingSerial, unread: [...unread] };
  listeners.forEach((listener) => listener());
}

/** The tab shown in the title bar: "hosts", "sftp", "settings", the pending serial form or a session id. */
export function activeTab(): string {
  if (view === "serial") return pendingSerial ?? "hosts";
  if (view === "terminal") return activeId;
  return view;
}

export function initializeTerminalStore() {
  if (initialized) return;
  initialized = true;
  onEvent("terminal:data", (event) => {
    const previous = buffers.get(event.sessionId) ?? "";
    const combined = previous + event.data;
    buffers.set(event.sessionId, combined.length > MAX_BUFFER ? combined.slice(-MAX_BUFFER) : combined);
    if (activeTab() !== event.sessionId) unread.add(event.sessionId);
    dataListeners.forEach((listener) => listener(event));
    emit();
  });
  onEvent("terminal:status", (event) => {
    if (event.status === "closed" || event.status === "error") {
      if (event.message) toast(event.message, true);
      terminals = terminals.filter((terminal) => terminal.id !== event.sessionId);
      buffers.delete(event.sessionId);
      unread.delete(event.sessionId);
      if (activeId === event.sessionId) activeId = terminals.at(-1)?.id ?? "";
      if (!terminals.length && !pendingSerial) view = "hosts";
    } else {
      terminals = terminals.map((terminal) =>
        terminal.id === event.sessionId ? { ...terminal, status: event.status } : terminal,
      );
    }
    if (view === "terminal" && !terminals.length && !pendingSerial) view = "hosts";
    emit();
  });
}

export async function openTerminal(input: TerminalOpenInput, title?: string) {
  initializeTerminalStore();
  const info = await invoke<TerminalInfo>("terminal:open", input);
  terminals = [...terminals.filter((item) => item.id !== info.id), { ...info, title: title || info.title }];
  activeId = info.id;
  view = "terminal";
  if (input.kind === "serial") pendingSerial = null;
  emit();
  return info;
}

export async function closeTerminal(id: string) {
  try {
    await invoke("terminal:close", { sessionId: id });
  } finally {
    terminals = terminals.filter((item) => item.id !== id);
    buffers.delete(id);
    unread.delete(id);
    if (activeId === id) activeId = terminals.at(-1)?.id ?? "";
    if (view === "terminal" && !terminals.length && !pendingSerial) view = "hosts";
    emit();
  }
}

/** Activates a title-bar tab: "hosts", "sftp", "settings", the serial form or a session id. */
export function activateTab(tab: string) {
  if (tab === "hosts") view = "hosts";
  else if (tab === "sftp") view = "sftp";
  else if (tab === "settings") view = "settings";
  else if (tab && tab === pendingSerial) view = "serial";
  else {
    activeId = tab;
    view = "terminal";
    unread.delete(tab);
  }
  emit();
}
export function showHosts() {
  view = "hosts";
  emit();
}
export function showLibrary() {
  showHosts();
}
export function showSettings() {
  view = "settings";
  emit();
}
export function showSftp(session: NonNullable<typeof sftp>) {
  sftp = session;
  view = "sftp";
  emit();
}
export function closeSftp() {
  sftp = null;
  view = "hosts";
  emit();
}

/** Opens the Serial tab (settings form). The tab becomes a real terminal once connected. */
export function openSerialSetup(): string {
  if (!pendingSerial) pendingSerial = `serial-setup-${Date.now()}`;
  view = "serial";
  emit();
  return pendingSerial;
}
export function discardSerialSetup() {
  pendingSerial = null;
  if (view === "serial") view = "hosts";
  emit();
}

export const terminalBuffer = (id: string) => buffers.get(id) ?? "";
/** Clears the persisted output of a session (used by "Clear screen"). */
export function clearTerminalBuffer(id: string) {
  buffers.delete(id);
}
export function subscribeTerminalData(listener: (event: TerminalDataEvent) => void) {
  dataListeners.add(listener);
  return () => dataListeners.delete(listener);
}
export function useTerminalState() {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => snapshot,
    () => snapshot,
  );
}
