import { useSyncExternalStore } from "react";
import type { Credential, Forwarding, Group, Host, KnownHost, SessionLog, Snippet } from "../../../shared/types";

export type ModalState =
  | { type: "host"; host?: Host }
  | { type: "group"; group?: Group }
  | { type: "credential"; credential?: Credential; generate?: boolean }
  | { type: "forwarding"; forwarding?: Forwarding; forwardingType?: Forwarding["type"] }
  | { type: "snippet"; snippet?: Snippet }
  | { type: "snippet-run"; snippet: Snippet }
  | { type: "known-host"; knownHost: KnownHost }
  | { type: "log"; log: SessionLog }
  | { type: "sftp-picker" }
  | { type: "serial" }
  | { type: "about" }
  | null;

let modal: ModalState = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((listener) => listener());
export const openModal = (next: Exclude<ModalState, null>) => {
  modal = next;
  emit();
};
export const closeModal = () => {
  modal = null;
  emit();
};
export function useModal() {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => modal,
    () => modal,
  );
}
