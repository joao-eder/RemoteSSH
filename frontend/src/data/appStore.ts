import { useSyncExternalStore } from "react";
import { EMPTY_STATE, type AppState } from "../../../shared/types";
import { invoke, isDesktop, onEvent } from "../platform";

let state: AppState = EMPTY_STATE;
let loading = isDesktop();
let loadError = "";
const listeners = new Set<() => void>();
let initialized = false;

const snapshot = () => ({ state, loading, loadError });
let currentSnapshot = snapshot();
function emit() {
  currentSnapshot = snapshot();
  listeners.forEach((listener) => listener());
}
function setState(next: AppState) {
  state = next;
  loading = false;
  loadError = "";
  emit();
}

export async function refreshState() {
  if (!isDesktop()) {
    loading = false;
    emit();
    return state;
  }
  try {
    const next = await invoke<AppState>("state:get");
    setState(next);
    return next;
  } catch (error) {
    loading = false;
    loadError = error instanceof Error ? error.message : String(error);
    emit();
    throw error;
  }
}

export function initializeAppStore() {
  if (initialized) return;
  initialized = true;
  onEvent("state:changed", setState);
  void refreshState().catch(() => undefined);
}

export async function mutate<T = unknown>(channel: string, payload?: unknown): Promise<T> {
  const result = await invoke<T>(channel, payload);
  await refreshState();
  return result;
}

export function useAppState() {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => currentSnapshot,
    () => currentSnapshot,
  );
}

export const getAppState = () => state;
