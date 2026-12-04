import { useSyncExternalStore } from "react";
import { invoke, isDesktop, onEvent } from "../platform";

let activeIds = new Set<string>();
let initialized = false;
const listeners = new Set<() => void>();
let snapshot = { activeIds };
const emit = () => {
  snapshot = { activeIds };
  listeners.forEach((listener) => listener());
};

export async function refreshForwardings() {
  if (!isDesktop()) return;
  const result = await invoke<string[] | Record<string, boolean>>("forwardings:status");
  activeIds = new Set(Array.isArray(result) ? result : Object.entries(result).filter(([, active]) => active).map(([id]) => id));
  emit();
}

export function initializeForwardingStore() {
  if (initialized) return;
  initialized = true;
  onEvent("forwarding:status", (event) => {
    const next = new Set(activeIds);
    if (event.active) next.add(event.id);
    else next.delete(event.id);
    activeIds = next;
    emit();
  });
  void refreshForwardings().catch(() => undefined);
}

export async function setForwardingActive(id: string, active: boolean) {
  await invoke(active ? "forwardings:start" : "forwardings:stop", { id });
  await refreshForwardings();
}

export function useForwardingState() {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => snapshot,
    () => snapshot,
  );
}
