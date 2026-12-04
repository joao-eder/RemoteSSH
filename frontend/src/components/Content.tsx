import { useRef, useState, type MouseEvent, type ReactNode } from "react";
import { Icon, type IconName } from "../icons/Icon";
import { IconButton } from "./Buttons";
import { Popover } from "./Popover";

/** Top toolbar of Keychain / Port Forwarding / Snippets / Known Hosts. */
export function Toolbar({ children, right }: { children: ReactNode; right?: ReactNode }) {
  return (
    <div className="flex h-[57px] shrink-0 items-center border-b border-border-toolbar bg-surface pr-[11px] pl-3">
      <div className="flex items-center gap-[15px]">{children}</div>
      <div className="ml-auto flex items-center gap-2">{right}</div>
    </div>
  );
}

export type ViewMode = "grid" | "list";

/** Search + grid/list buttons on the right of most toolbars. */
export function ViewControls({ view, onView, onSearch }: { view: ViewMode; onView: (v: ViewMode) => void; onSearch?: () => void }) {
  return (
    <>
      <IconButton icon="search" label="Buscar" onClick={onSearch} />
      <IconButton icon="grid" label="Grade" active={view === "grid"} onClick={() => onView("grid")} />
      <IconButton icon="list" label="Lista" active={view === "list"} onClick={() => onView("list")} />
    </>
  );
}

/** Grid icon that opens the "Grid ✓ / List" menu (Hosts toolbar). The icon follows the current mode. */
export function ViewMenu({ view, onView }: { view: ViewMode; onView: (v: ViewMode) => void }) {
  const [open, setOpen] = useState(false);
  const btn = useRef<HTMLButtonElement>(null);
  const items: { id: ViewMode; label: string; icon: IconName }[] = [
    { id: "grid", label: "Grid", icon: "grid" },
    { id: "list", label: "List", icon: "rows" },
  ];
  return (
    <div className="relative">
      <IconButton ref={btn} icon={view === "grid" ? "grid" : "rows"} label="Exibição" aria-expanded={open} active={open} onClick={() => setOpen((o) => !o)} />
      <Popover open={open} onClose={() => setOpen(false)} anchor={btn} className="top-[calc(100%+8px)] right-[-60px]">
        <div className="flex w-[138px] flex-col gap-0.5 rounded-lg border border-input bg-dropdown p-1.5 shadow-popover">
          {items.map((it) => (
            <button
              key={it.id}
              role="menuitemradio"
              aria-checked={view === it.id}
              onClick={() => {
                onView(it.id);
                setOpen(false);
              }}
              className="flex h-8 items-center gap-2.5 rounded-md px-2.5 text-left text-[13px] font-medium hover:bg-input"
            >
              <Icon name={it.icon} size={16} className="text-fg-secondary" />
              <span className="flex-1">{it.label}</span>
              {view === it.id && <Icon name="check" size={14} className="text-fg-secondary" />}
            </button>
          ))}
        </div>
      </Popover>
    </div>
  );
}

export function SectionTitle({ children }: { children: ReactNode }) {
  return <h2 className="text-sm leading-5 font-bold">{children}</h2>;
}

/** Card grid: 4 columns at the reference width, fewer when the window is narrower. */
export function CardGrid({ view = "grid", children }: { view?: ViewMode; children: ReactNode }) {
  return (
    <div className={view === "grid" ? "grid grid-cols-[repeat(auto-fill,minmax(290px,1fr))] gap-x-4 gap-y-5" : "flex flex-col gap-[9px]"}>
      {children}
    </div>
  );
}

type CardProps = {
  title: string;
  subtitle?: string;
  icon: IconName;
  view?: ViewMode;
  /** highlighted with a ring (clicked card) */
  selected?: boolean;
  onClick?: () => void;
  onDoubleClick?: () => void;
  onContextMenu?: (e: MouseEvent) => void;
  /** shows the pencil button on hover (opens Host Details) */
  onEdit?: () => void;
};

/** Group / host / known-host card. Click selects, double-click connects, the pencil edits (as in Termius). */
export function Card({ title, subtitle, icon, view = "grid", selected, onClick, onDoubleClick, onContextMenu, onEdit }: CardProps) {
  const list = view === "list";
  return (
    <div
      role="button"
      tabIndex={0}
      aria-pressed={selected}
      onClick={onClick}
      onDoubleClick={onDoubleClick}
      onContextMenu={onContextMenu}
      onKeyDown={(e) => e.key === "Enter" && onDoubleClick?.()}
      title={title}
      className={`group flex min-w-0 cursor-default items-center rounded-[10px] text-left outline-none ${
        list ? "h-[54px] gap-3 px-1" : "h-[54px] gap-[11px] bg-surface pr-2 pl-2"
      } ${selected ? "ring-2 ring-accent-ring ring-inset" : ""} ${list ? "hover:bg-surface" : "hover:bg-card-hover"} focus-visible:ring-2 focus-visible:ring-accent-ring`}
    >
      <span className={`flex shrink-0 items-center justify-center rounded-lg bg-accent ${list ? "h-10 w-10" : "h-[38px] w-[38px]"}`}>
        <Icon name={icon} size={22} />
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-sm leading-5 font-semibold">{title}</span>
        {subtitle && <span className="truncate text-xs leading-4 text-fg-card-sub">{subtitle}</span>}
      </span>
      {onEdit && (
        <button
          aria-label={`Editar ${title}`}
          title="Edit"
          onClick={(e) => {
            e.stopPropagation();
            onEdit();
          }}
          onDoubleClick={(e) => e.stopPropagation()}
          className="invisible flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-fg-secondary group-hover:visible hover:bg-input hover:text-fg focus-visible:visible"
        >
          <Icon name="pencil" size={16} />
        </button>
      )}
    </div>
  );
}

/** Centered placeholder shown when a section has no items. */
export function EmptyState({ icon, title, description }: { icon: IconName; title: string; description: string }) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center pb-[30px] text-center">
      <span className="flex h-[60px] w-[60px] items-center justify-center rounded-xl border border-border-empty bg-empty-tile">
        <Icon name={icon} size={20} />
      </span>
      <h3 className="mt-[29px] text-lg leading-6 font-semibold">{title}</h3>
      <p className="mt-[9px] text-sm leading-5 text-fg-secondary">{description}</p>
    </div>
  );
}
