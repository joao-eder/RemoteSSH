/** Client-side display filters of the Hosts page (group drill-in, tag filter, sort). */
import { useSyncExternalStore } from "react";

export type HostSort = "label" | "recent" | "protocol";

type State = { groupPath: string; tags: string[]; sort: HostSort };

let state: State = { groupPath: "", tags: [], sort: "label" };
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((listener) => listener());

export const hostFilters = {
  get: () => state,
  subscribe(l: () => void) {
    listeners.add(l);
    return () => listeners.delete(l);
  },
  set(p: Partial<State>) {
    state = { ...state, ...p };
    emit();
  },
  clearGroup() {
    state = { ...state, groupPath: "" };
    emit();
  },
  toggleTag(tag: string) {
    state = { ...state, tags: state.tags.includes(tag) ? state.tags.filter((t) => t !== tag) : [...state.tags, tag] };
    emit();
  },
};

export function useHostFilters() {
  return useSyncExternalStore(hostFilters.subscribe, hostFilters.get);
}

/** Hosts directly inside `groupPath` (top level), or every host when empty. */
export function hostInGroup(groupPath: string | undefined, filter: string): boolean {
  if (!filter) return true;
  const path = groupPath ?? "";
  return path === filter || path.startsWith(`${filter}/`);
}
