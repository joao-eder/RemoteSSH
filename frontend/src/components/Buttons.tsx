import { useRef, useState, type ButtonHTMLAttributes, type Ref } from "react";
import { Icon, type IconName } from "../icons/Icon";
import { Popover } from "./Popover";

export type MenuItem = { id: string; label: string; icon?: IconName };

/** Dropdown list (Termius style): used by SplitButton. */
export function Dropdown({ items, onSelect }: { items: MenuItem[]; onSelect: (id: string) => void }) {
  return (
    <div className="flex w-[212px] flex-col gap-0.5 rounded-lg border border-input bg-dropdown p-1.5 shadow-popover">
      {items.map((it) => (
        <button
          key={it.id}
          role="menuitem"
          onClick={() => onSelect(it.id)}
          className="flex h-8 items-center gap-2.5 rounded-md px-3 text-left text-[13px] font-medium text-fg hover:bg-input"
        >
          {it.icon && <Icon name={it.icon} size={16} />}
          {it.label}
        </button>
      ))}
    </div>
  );
}

type SplitProps = {
  label: string;
  onClick?: () => void;
  /** Items of the chevron dropdown. */
  menu: MenuItem[];
  onMenuSelect?: (id: string) => void;
};

/** "+ New host ▾" — main action plus a dropdown with related actions. */
export function SplitButton({ label, onClick, menu, onMenuSelect }: SplitProps) {
  const [open, setOpen] = useState(false);
  const chevron = useRef<HTMLButtonElement>(null);
  return (
    <div className="relative flex gap-[3px]">
      <button
        onClick={onClick}
        className="flex h-7 items-center gap-1.5 rounded-l-md bg-button pr-2.5 pl-2 text-sm font-semibold text-fg hover:bg-input"
      >
        <Icon name="plus" size={16} />
        {label}
      </button>
      <button
        ref={chevron}
        aria-label={`${label}: mais opções`}
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className={`flex h-7 w-[30px] items-center justify-center rounded-r-md hover:bg-input ${open ? "bg-input" : "bg-button"}`}
      >
        <Icon name={open ? "chevron-up" : "chevron-down"} size={16} />
      </button>
      <Popover open={open} onClose={() => setOpen(false)} anchor={chevron} className="top-[calc(100%+6px)] left-0">
        <Dropdown
          items={menu}
          onSelect={(id) => {
            setOpen(false);
            onMenuSelect?.(id);
          }}
        />
      </Popover>
    </div>
  );
}

type GhostProps = ButtonHTMLAttributes<HTMLButtonElement> & { icon: IconName; label: string };

/** Icon + label, no background ("Terminal", "Serial", "Certificate"…). */
export function GhostButton({ icon, label, className = "", ...rest }: GhostProps) {
  return (
    <button {...rest} className={`flex h-7 items-center gap-[9px] rounded-md px-2 text-sm font-semibold text-fg hover:bg-hover ${className}`}>
      <Icon name={icon} size={16} />
      {label}
    </button>
  );
}

/** Filled button with only a label ("Import"). */
export function SecondaryButton({ label, className = "", ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return (
    <button {...rest} className={`flex h-7 items-center rounded-md bg-button px-3 text-sm font-semibold text-fg hover:bg-input ${className}`}>
      {label}
    </button>
  );
}

type IconBtnProps = ButtonHTMLAttributes<HTMLButtonElement> & { icon: IconName; label: string; active?: boolean };

/** Square toolbar icon (search, grid/list view, tags). `label` is the tooltip / aria-label. */
export function IconButton({ icon, label, active, className = "", ref, ...rest }: IconBtnProps & { ref?: Ref<HTMLButtonElement> }) {
  return (
    <button
      ref={ref}
      {...rest}
      title={label}
      aria-label={label}
      aria-pressed={active}
      className={`flex h-7 w-8 items-center justify-center rounded-md text-fg hover:bg-hover ${active ? "bg-hover" : ""} ${className}`}
    >
      <Icon name={icon} size={18} />
    </button>
  );
}
