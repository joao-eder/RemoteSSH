import { useEffect, useSyncExternalStore } from "react";

type Toast = { id: number; text: string; error?: boolean } | null;

let current: Toast = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

/** Short message at the bottom of the window ("12 hosts importados", CSV errors…). */
export function toast(text: string, error = false) {
  current = { id: Date.now(), text, error };
  emit();
}

export function Toaster() {
  const t = useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => current,
  );
  useEffect(() => {
    if (!t) return;
    const timer = setTimeout(() => {
      if (current?.id === t.id) {
        current = null;
        emit();
      }
    }, 4000);
    return () => clearTimeout(timer);
  }, [t]);
  if (!t) return null;
  return (
    <div
      role="status"
      className={`fixed bottom-5 left-1/2 z-50 -translate-x-1/2 rounded-lg border px-4 py-2.5 text-sm font-medium shadow-popover ${
        t.error ? "border-[#5c2b2b] bg-[#2a1717] text-[#f2c4c4]" : "border-input bg-dropdown text-fg"
      }`}
    >
      {t.text}
    </div>
  );
}
