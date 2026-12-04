import { useEffect, useRef, type ReactNode, type RefObject } from "react";

/** Closes on click outside `ref` (and outside `ignore`) or on Escape. */
export function useDismiss(ref: RefObject<HTMLElement | null>, onClose: () => void, ignore?: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node;
      if (ref.current?.contains(t) || ignore?.current?.contains(t)) return;
      onClose();
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [ref, onClose, ignore]);
}

type PopoverProps = {
  open: boolean;
  onClose: () => void;
  anchor: RefObject<HTMLElement | null>;
  className?: string;
  children: ReactNode;
};

/** Absolutely positioned panel under its (relatively positioned) parent. */
export function Popover({ open, onClose, anchor, className = "", children }: PopoverProps) {
  const ref = useRef<HTMLDivElement>(null);
  useDismiss(ref, onClose, anchor);
  if (!open) return null;
  return (
    <div ref={ref} role="menu" className={`absolute z-50 ${className}`}>
      {children}
    </div>
  );
}
