import { useEffect, useRef, type ReactNode } from "react";
import { Icon } from "../icons/Icon";

export function Modal({
  title,
  description,
  children,
  onClose,
  wide = false,
}: {
  title: string;
  description?: string;
  children: ReactNode;
  onClose: () => void;
  wide?: boolean;
}) {
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const timer = window.setTimeout(() => panel.current?.querySelector<HTMLElement>("input, select, textarea, button")?.focus(), 0);
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
      if (event.key !== "Tab" || !panel.current) return;
      const focusable = [...panel.current.querySelectorAll<HTMLElement>("button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex='0']")];
      if (!focusable.length) return;
      const first = focusable[0];
      const last = focusable.at(-1)!;
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("keydown", onKey);
      previous?.focus();
    };
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/65 p-6" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={`flex max-h-[90vh] ${wide ? "w-[760px]" : "w-[520px]"} flex-col overflow-hidden rounded-xl border border-input bg-surface shadow-popover`}
      >
        <div className="flex shrink-0 items-start border-b border-border px-6 py-5">
          <div>
            <h2 className="text-lg font-semibold">{title}</h2>
            {description && <p className="mt-1 text-xs leading-5 text-fg-secondary">{description}</p>}
          </div>
          <button onClick={onClose} aria-label="Fechar" className="ml-auto flex h-8 w-8 items-center justify-center rounded-md text-fg-secondary hover:bg-input hover:text-fg">
            <Icon name="win-close" size={17} />
          </button>
        </div>
        <div className="min-h-0 overflow-y-auto p-6">{children}</div>
      </div>
    </div>
  );
}

export function Field({ label, hint, children, className = "" }: { label: string; hint?: string; children: ReactNode; className?: string }) {
  return (
    <label className={`flex min-w-0 flex-col gap-1.5 ${className}`}>
      <span className="text-xs font-medium text-fg">{label}</span>
      {children}
      {hint && <span className="text-[11px] leading-4 text-fg-secondary">{hint}</span>}
    </label>
  );
}

export const inputClass =
  "h-10 w-full rounded-lg border border-border bg-input px-3 text-sm text-fg outline-none placeholder:text-fg-muted focus:border-[#456552] disabled:opacity-50";

export function FormButtons({ onCancel, busy, submitLabel = "Save" }: { onCancel: () => void; busy: boolean; submitLabel?: string }) {
  return (
    <div className="col-span-full mt-2 flex justify-end gap-2 border-t border-border pt-4">
      <button type="button" onClick={onCancel} className="h-9 rounded-lg px-4 text-sm font-medium text-fg-secondary hover:bg-input hover:text-fg">
        Cancel
      </button>
      <button type="submit" disabled={busy} className="h-9 min-w-24 rounded-lg bg-accent px-4 text-sm font-semibold text-fg hover:bg-accent-hover disabled:cursor-wait disabled:opacity-60">
        {busy ? "Saving…" : submitLabel}
      </button>
    </div>
  );
}

export function FormError({ children }: { children: ReactNode }) {
  if (!children) return null;
  return <p role="alert" className="col-span-full rounded-lg border border-[#653b3b] bg-[#321f1f] px-3 py-2 text-xs leading-5 text-[#f1bcbc]">{children}</p>;
}
