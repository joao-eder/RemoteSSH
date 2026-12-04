import { useRef, useState, type CSSProperties } from "react";
import { Icon, type IconName } from "../icons/Icon";
import { Dropdown, type MenuItem } from "./Buttons";
import { Popover } from "./Popover";

export type AppMenuAction =
  | "hosts" | "sftp" | "settings"
  | "open-hosts-file" | "save-hosts-file" | "import-csv" | "export-csv"
  | "new-local-terminal" | "new-serial-connection"
  | "edit" | "copy" | "cut" | "paste" | "select-all"
  | "view" | "reload" | "toggle-fullscreen" | "zoom-in" | "zoom-out" | "reset-zoom"
  | "window" | "minimize" | "maximize"
  | "help" | "about" | "exit";

type Submenu = "edit" | "view" | "window" | "help";
type MenuEntry = { id: AppMenuAction; label: string; shortcut?: string; submenu?: Submenu } | "divider";

const APP_MENU: MenuEntry[] = [
  { id: "hosts", label: "Hosts", shortcut: "Ctrl+1" },
  { id: "sftp", label: "SFTP", shortcut: "Ctrl+2" },
  { id: "settings", label: "Settings", shortcut: "Ctrl+," },
  "divider",
  { id: "open-hosts-file", label: "Open Hosts File…", shortcut: "Ctrl+O" },
  { id: "save-hosts-file", label: "Save Hosts File", shortcut: "Ctrl+S" },
  { id: "import-csv", label: "Import from CSV…" },
  { id: "export-csv", label: "Export to CSV…" },
  "divider",
  { id: "new-local-terminal", label: "New Local Terminal" },
  { id: "new-serial-connection", label: "New Serial Connection" },
  { id: "edit", label: "Edit", submenu: "edit" },
  { id: "view", label: "View", submenu: "view" },
  { id: "window", label: "Window", submenu: "window" },
  { id: "help", label: "Help", submenu: "help" },
  "divider",
  { id: "exit", label: "Exit" },
];

const SUBMENUS: Record<Submenu, { id: AppMenuAction; label: string; shortcut?: string }[]> = {
  edit: [
    { id: "cut", label: "Cut", shortcut: "Ctrl+X" },
    { id: "copy", label: "Copy", shortcut: "Ctrl+C" },
    { id: "paste", label: "Paste", shortcut: "Ctrl+V" },
    { id: "select-all", label: "Select All", shortcut: "Ctrl+A" },
  ],
  view: [
    { id: "reload", label: "Reload", shortcut: "Ctrl+R" },
    { id: "toggle-fullscreen", label: "Toggle Full Screen", shortcut: "F11" },
    { id: "zoom-in", label: "Zoom In", shortcut: "Ctrl++" },
    { id: "zoom-out", label: "Zoom Out", shortcut: "Ctrl+-" },
    { id: "reset-zoom", label: "Reset Zoom", shortcut: "Ctrl+0" },
  ],
  window: [
    { id: "minimize", label: "Minimize", shortcut: "Ctrl+M" },
    { id: "maximize", label: "Maximize / Restore" },
  ],
  help: [{ id: "about", label: "About RemoteSSH" }],
};

/** Native-looking menu opened by the hamburger, matching the visual reference. */
export function AppMenu({ onSelect }: { onSelect: (a: AppMenuAction) => void }) {
  const [submenu, setSubmenu] = useState<Submenu | null>(null);
  return (
    <div onMouseLeave={() => setSubmenu(null)} className="w-[234px] rounded border border-[#2b2b2b] bg-menu py-1.5 font-menu text-xs shadow-popover">
      {APP_MENU.map((entry, index) => {
        if (entry === "divider") return <div key={`d${index}`} className="flex h-[13px] items-center"><div className="h-px w-full bg-menu-divider" /></div>;
        const children = entry.submenu ? SUBMENUS[entry.submenu] : undefined;
        return <div key={entry.id} className="relative" onMouseEnter={() => setSubmenu(entry.submenu ?? null)}>
          <button
            role="menuitem"
            aria-haspopup={children ? "menu" : undefined}
            aria-expanded={children ? submenu === entry.submenu : undefined}
            onClick={() => entry.submenu ? setSubmenu(submenu === entry.submenu ? null : entry.submenu) : onSelect(entry.id)}
            className="flex h-7 w-full items-center justify-between px-6 text-left text-menu-fg hover:bg-menu-hover"
          >
            {entry.label}
            {entry.shortcut && <span className="text-menu-shortcut">{entry.shortcut}</span>}
            {children && <Icon name="chevron-right" size={14} className="text-menu-shortcut" />}
          </button>
          {children && submenu === entry.submenu && <div role="menu" className="absolute top-0 left-[calc(100%-4px)] z-10 w-[220px] rounded border border-[#2b2b2b] bg-menu py-1.5 shadow-popover">
            {children.map((child) => <button key={child.id} role="menuitem" onClick={() => onSelect(child.id)} className="flex h-7 w-full items-center justify-between px-4 text-left text-menu-fg hover:bg-menu-hover"><span>{child.label}</span>{child.shortcut && <span className="text-menu-shortcut">{child.shortcut}</span>}</button>)}
          </div>}
        </div>;
      })}
    </div>
  );
}

function WinButton({ icon, label, onClick }: { icon: IconName; label: string; onClick?: () => void }) {
  return (
    <button aria-label={label} title={label} onClick={onClick} className="flex h-8 w-[35px] items-center justify-center rounded text-icon-titlebar hover:bg-white/5">
      <Icon name={icon} size={18} />
    </button>
  );
}

/** Items of the hosts-file tab menu (▾ next to the file name). */
export type HostsFileAction = "open" | "save" | "import" | "export" | "template";

const FILE_MENU: (MenuItem & { id: HostsFileAction })[] = [
  { id: "open", label: "Open hosts file…", icon: "folder" },
  { id: "save", label: "Save", icon: "save" },
  { id: "import", label: "Import from CSV…", icon: "file-import" },
  { id: "export", label: "Export to CSV…", icon: "file-export" },
  { id: "template", label: "CSV template", icon: "file" },
];

export type TitleBarProps = {
  onMenuAction?: (a: AppMenuAction) => void;
  /** name of the open hosts file (local CSV) */
  fileName: string;
  /** hosts changed since the file was opened/saved */
  dirty?: boolean;
  onHostsClick?: () => void;
  onFileAction?: (a: HostsFileAction) => void;
  onSftpClick?: () => void;
  onNewTab?: () => void;
  onNotifications?: () => void;
  onMinimize?: () => void;
  onMaximize?: () => void;
  onClose?: () => void;
};

export function TitleBar(p: TitleBarProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [fileOpen, setFileOpen] = useState(false);
  const burger = useRef<HTMLButtonElement>(null);
  const fileChevron = useRef<HTMLButtonElement>(null);
  return (
    <header className="relative flex h-[51px] shrink-0 items-center border-b border-border bg-titlebar" style={{ WebkitAppRegion: "drag" } as CSSProperties}>
      <div className="flex items-center" style={{ WebkitAppRegion: "no-drag" } as CSSProperties}>
        <button
          ref={burger}
          aria-label="Menu"
          aria-expanded={menuOpen}
          onClick={() => setMenuOpen((o) => !o)}
          className="ml-[10px] flex h-7 w-7 items-center justify-center rounded text-icon-titlebar hover:bg-white/5"
        >
          <Icon name="menu" size={20} />
        </button>

        {/* Hosts tab: the local hosts file (CSV) + its menu */}
        <div className="relative ml-[7px] flex h-[26px] gap-0.5">
          <button onClick={p.onHostsClick} title={p.fileName} className="flex items-center gap-[7px] rounded-l-md bg-tab pr-2.5 pl-2 text-sm font-semibold">
            <Icon name="file" size={16} />
            <span className="max-w-[160px] truncate">{p.fileName}</span>
            {p.dirty && <span aria-label="alterações não salvas" className="h-[7px] w-[7px] rounded-full bg-accent-light" />}
          </button>
          <button
            ref={fileChevron}
            aria-label="Arquivo de hosts"
            aria-expanded={fileOpen}
            onClick={() => setFileOpen((o) => !o)}
            className={`flex w-[29px] items-center justify-center rounded-r-md ${fileOpen ? "bg-input" : "bg-tab"}`}
          >
            <Icon name="chevron-down" size={16} />
          </button>
          <Popover open={fileOpen} onClose={() => setFileOpen(false)} anchor={fileChevron} className="top-[calc(100%+6px)] left-0">
            <Dropdown
              items={FILE_MENU}
              onSelect={(id) => {
                setFileOpen(false);
                p.onFileAction?.(id as HostsFileAction);
              }}
            />
          </Popover>
        </div>

        {/* SFTP tab */}
        <button onClick={p.onSftpClick} className="ml-[7px] flex h-[26px] items-center gap-2 rounded-md bg-tab-secondary pr-3.5 pl-[9px] text-sm font-semibold">
          <Icon name="folder" size={16} />
          SFTP
        </button>

        <button aria-label="Nova aba" onClick={p.onNewTab} className="ml-[9px] flex h-7 w-7 items-center justify-center rounded text-icon-titlebar hover:bg-white/5">
          <Icon name="plus" size={18} />
        </button>
      </div>

      <div className="ml-auto mr-[8px] flex items-center" style={{ WebkitAppRegion: "no-drag" } as CSSProperties}>
        <WinButton icon="bell" label="Notificações" onClick={p.onNotifications} />
        <WinButton icon="win-minimize" label="Minimizar" onClick={p.onMinimize} />
        <WinButton icon="win-restore" label="Restaurar" onClick={p.onMaximize} />
        <WinButton icon="win-close" label="Fechar" onClick={p.onClose} />
      </div>

      <Popover open={menuOpen} onClose={() => setMenuOpen(false)} anchor={burger} className="top-[18px] left-[19px]">
        <AppMenu
          onSelect={(a) => {
            setMenuOpen(false);
            p.onMenuAction?.(a);
          }}
        />
      </Popover>
    </header>
  );
}
