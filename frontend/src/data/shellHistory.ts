/** Shell history: commands typed in terminal tabs, captured from the session
 * echo (the same source the terminal side panel uses). Shared by the panel and
 * the Snippets "Shell History" view. Local only — persisted in localStorage,
 * never leaves the machine. */
import { useSyncExternalStore } from "react";

export type ShellHistoryEntry = {
  id: string;
  command: string;
  sessionId: string;
  /** session title at record time (host name / "Local Terminal") */
  sessionTitle: string;
  at: string;
};

const STORAGE_KEY = "remotessh.shellHistory";
const MAX_ENTRIES = 500;
const EMPTY: ShellHistoryEntry[] = [];

/** Turns anything read back from storage into a valid entry list (never throws). */
export function sanitizeEntries(value: unknown): ShellHistoryEntry[] {
  if (!Array.isArray(value)) return [];
  const entries = value
    .filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === "object")
    .map((item, index) => ({
      id: typeof item.id === "string" && item.id ? item.id : `sh-${index}`,
      command: typeof item.command === "string" ? item.command.trim() : "",
      sessionId: typeof item.sessionId === "string" ? item.sessionId : "",
      sessionTitle: typeof item.sessionTitle === "string" ? item.sessionTitle : "",
      at: typeof item.at === "string" ? item.at : "",
    }))
    .filter((item) => item.command);
  return entries.slice(-MAX_ENTRIES);
}

function loadState(): ShellHistoryEntry[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    return sanitizeEntries(JSON.parse(raw));
  } catch {
    return [];
  }
}

function persist() {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    /* storage unavailable: history stays for this app run only */
  }
}

let state: ShellHistoryEntry[] = loadState();
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((listener) => listener());
}

export const shellHistory = {
  get: () => state,
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
  /** Records a typed command (newest last). An immediate repeat of the same
   * session's last entry only refreshes the timestamp (Enter spam stays one line). */
  record(sessionId: string, sessionTitle: string, command: string) {
    const trimmed = command.trim();
    if (!trimmed) return;
    const last = state.at(-1);
    if (last && last.sessionId === sessionId && last.command === trimmed) {
      state = [...state.slice(0, -1), { ...last, at: new Date().toISOString() }];
    } else {
      const entry: ShellHistoryEntry = { id: `sh-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`, command: trimmed, sessionId, sessionTitle, at: new Date().toISOString() };
      state = [...state, entry].slice(-MAX_ENTRIES);
    }
    persist();
    emit();
  },
  remove(id: string) {
    state = state.filter((entry) => entry.id !== id);
    persist();
    emit();
  },
  clear() {
    state = [];
    persist();
    emit();
  },
};

/** Commands of one session, deduplicated with the most recent occurrence kept
 * and moved to the end (newest last — the terminal panel reverses for display). */
export function sessionCommands(sessionId: string): string[] {
  const seen = new Set<string>();
  const commands: string[] = [];
  for (let index = state.length - 1; index >= 0; index -= 1) {
    const entry = state[index];
    if (entry.sessionId !== sessionId || seen.has(entry.command)) continue;
    seen.add(entry.command);
    commands.unshift(entry.command);
  }
  return commands;
}

export function useSessionHistory(sessionId: string): string[] {
  useSyncExternalStore(shellHistory.subscribe, shellHistory.get, () => EMPTY);
  return sessionCommands(sessionId);
}

export function useShellHistory(): ShellHistoryEntry[] {
  return useSyncExternalStore(shellHistory.subscribe, shellHistory.get, () => EMPTY);
}

/** Called by the terminal when the session echo completes a typed line. */
export function recordShellCommand(sessionId: string, sessionTitle: string, command: string) {
  shellHistory.record(sessionId, sessionTitle, command);
}
