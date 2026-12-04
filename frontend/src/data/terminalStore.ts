import { useSyncExternalStore } from "react";
import type { TerminalDataEvent, TerminalInfo, TerminalOpenInput } from "../../../shared/types";
import { invoke, onEvent } from "../platform";
import { toast } from "../components/Toast";

const MAX_BUFFER = 2_000_000;
let terminals: TerminalInfo[] = [];
let activeId = "";
let view: "library" | "terminal" | "sftp" | "settings" = "library";
let sftp: { sessionId: string; hostId: string; title: string; initialPath?: string } | null = null;
const buffers = new Map<string, string>();
const listeners = new Set<() => void>();
const dataListeners = new Set<(event: TerminalDataEvent) => void>();
let initialized = false;

type WorkspaceView = "library" | "terminal" | "sftp" | "settings";
type SftpSession = { sessionId: string; hostId: string; title: string; initialPath?: string } | null;
type TerminalSnapshot = { terminals: TerminalInfo[]; activeId: string; view: WorkspaceView; sftp: SftpSession };
let snapshot: TerminalSnapshot = { terminals, activeId, view, sftp };
function emit() {
  snapshot = { terminals, activeId, view, sftp };
  listeners.forEach((listener) => listener());
}

export function initializeTerminalStore() {
  if (initialized) return;
  initialized = true;
  onEvent("terminal:data", (event) => {
    const previous = buffers.get(event.sessionId) ?? "";
    const combined = previous + event.data;
    buffers.set(event.sessionId, combined.length > MAX_BUFFER ? combined.slice(-MAX_BUFFER) : combined);
    dataListeners.forEach((listener) => listener(event));
  });
  onEvent("terminal:status", (event) => {
    if (event.status === "closed" || event.status === "error") {
      if (event.message) toast(event.message, true);
      terminals = terminals.filter((terminal) => terminal.id !== event.sessionId);
      buffers.delete(event.sessionId);
      if (activeId === event.sessionId) activeId = terminals.at(-1)?.id ?? "";
      if (!terminals.length) view = "library";
    } else {
      terminals = terminals.map((terminal) =>
        terminal.id === event.sessionId ? { ...terminal, status: event.status } : terminal,
      );
    }
    emit();
  });
}

export async function openTerminal(input: TerminalOpenInput, title?: string) {
  initializeTerminalStore();
  const info = await invoke<TerminalInfo>("terminal:open", input);
  terminals = [...terminals.filter((item) => item.id !== info.id), { ...info, title: title || info.title }];
  activeId = info.id;
  view = "terminal";
  emit();
  return info;
}

export async function closeTerminal(id: string) {
  try {
    await invoke("terminal:close", { sessionId: id });
  } finally {
    terminals = terminals.filter((item) => item.id !== id);
    buffers.delete(id);
    if (activeId === id) activeId = terminals.at(-1)?.id ?? "";
    if (!terminals.length) view = "library";
    emit();
  }
}

export function setActiveTerminal(id: string) {
  activeId = id;
  view = "terminal";
  emit();
}
export function showLibrary() {
  view = "library";
  emit();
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
  view = "library";
  emit();
}

export const terminalBuffer = (id: string) => buffers.get(id) ?? "";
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
