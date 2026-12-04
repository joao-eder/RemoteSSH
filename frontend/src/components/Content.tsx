import type { MouseEvent, ReactNode } from "react";
import { Icon, type IconName } from "../icons/Icon";
import { IconButton } from "./Buttons";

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

export function SectionTitle({ children }: { children: ReactNode }) {
  return <h2 className="text-sm leading-5 font-bold">{children}</h2>;
}

/** Card grid: 4 columns at the reference width, fewer when the window is narrower. */
export function CardGrid({ view = "grid", children }: { view?: ViewMode; children: ReactNode }) {
  return (
    <div className={view === "grid" ? "grid grid-cols-[repeat(auto-fill,minmax(290px,1fr))] gap-x-4 gap-y-5" : "flex flex-col gap-2"}>
      {children}
    </div>
  );
}

type CardProps = {
  title: string;
  subtitle?: string;
  icon: IconName;
  onClick?: () => void;
  onDoubleClick?: () => void;
  onContextMenu?: (e: MouseEvent) => void;
};

/** Group / host / known-host card. Double-click connects (as in Termius). */
export function Card({ title, subtitle, icon, onClick, onDoubleClick, onContextMenu }: CardProps) {
  return (
    <button
      onClick={onClick}
      onDoubleClick={onDoubleClick}
      onContextMenu={onContextMenu}
      title={title}
      className="flex h-[54px] min-w-0 items-center gap-[11px] rounded-[10px] bg-surface pr-3 pl-2 text-left hover:bg-card-hover"
    >
      <span className="flex h-[38px] w-[38px] shrink-0 items-center justify-center rounded-lg bg-accent">
        <Icon name={icon} size={22} />
      </span>
      <span className="flex min-w-0 flex-col">
        <span className="truncate text-sm leading-5 font-semibold">{title}</span>
        {subtitle && <span className="truncate text-xs leading-4 text-fg-card-sub">{subtitle}</span>}
      </span>
    </button>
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
