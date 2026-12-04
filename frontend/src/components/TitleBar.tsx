import { useRef, useState, type CSSProperties } from "react";
import { Icon, type IconName } from "../icons/Icon";
import { Dropdown, type MenuItem } from "./Buttons";
import { Popover } from "./Popover";

export type AppMenuAction =
  | "hosts" | "sftp" | "settings"
  | "open-hosts-file" | "save-hosts-file" | "import-csv" | "export-csv"
  | "new-local-terminal" | "new-serial-connection"
  | "edit" | "view" | "window" | "help" | "exit"
  | "copy" | "cut" | "paste" | "select-all"
  | "reload" | "toggle-fullscreen" | "zoom-in" | "zoom-out" | "reset-zoom"
  | "minimize" | "maximize" | "about";

type MenuEntry = { id: AppMenuAction; label: string; shortcut?: string; submenu?: MenuEntry[] } | "divider";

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
  { id: "new-local-terminal", label: "New Local Terminal", shortcut: "Ctrl+L" },
  { id: "new-serial-connection", label: "New Serial Connection" },
  {
    id: "edit", label: "Edit", submenu: [
      { id: "copy", label: "Copy" },
      { id: "cut", label: "Cut" },
      { id: "paste", label: "Paste" },
      { id: "select-all", label: "Select All" },
    ],
  },
  {
    id: "view", label: "View", submenu: [
      { id: "reload", label: "Reload" },
      { id: "toggle-fullscreen", label: "Toggle Fullscreen" },
      { id: "zoom-in", label: "Zoom In" },
      { id: "zoom-out", label: "Zoom Out" },
      { id: "reset-zoom", label: "Reset Zoom" },
    ],
  },
  {
    id: "window", label: "Window", submenu: [
      { id: "minimize", label: "Minimize" },
      { id: "maximize", label: "Maximize" },
      { id: "exit", label: "Close" },
    ],
  },
  {
    id: "help", label: "Help", submenu: [
      { id: "about", label: "About RemoteSSH" },
    ],
  },
  "divider",
  { id: "exit", label: "Exit" },
];

/** Native-looking menu opened by the hamburger (matches the Windows menu in the screenshot). */
const findEntry = (id: AppMenuAction) => APP_MENU.find((e): e is Exclude<MenuEntry, "divider"> => e !== "divider" && e.id === id);

export function AppMenu({ onSelect }: { onSelect: (a: AppMenuAction) => void }) {
  const [openSubmenu, setOpenSubmenu] = useState<AppMenuAction | null>(null);
  const entries = openSubmenu ? (findEntry(openSubmenu)?.submenu ?? null) : null;
  const visible = entries ?? APP_MENU;
  const back = entries ? openSubmenu : null;
  return (
    <div className="w-[234px] rounded border border-[#2b2b2b] bg-menu py-1.5 font-menu text-xs shadow-popover">
      {back && (
        <button
          key="__back"
          role="menuitem"
          onClick={() => setOpenSubmenu(null)}
          className="flex h-7 w-full items-center gap-2 px-3 text-left text-menu-fg hover:bg-menu-hover"
        >
          {back && <div className="my-1 h-px bg-menu-divider" />}
          <Icon name="chevron-right" size={14} className="rotate-180 text-menu-shortcut" />
          {findEntry(back)?.label}
        </button>
      )}
      {back && <div className="my-1 h-px bg-menu-divider" />}
      {visible.map((e, i) =>
        e === "divider" ? (
          <div key={`d${i}`} className="flex h-[13px] items-center">
            <div className="h-px w-full bg-menu-divider" />
          </div>
        ) : (
          <button
            key={e.id}
            role="menuitem"
            onClick={() => {
              if (e.submenu) setOpenSubmenu(e.id);
              else onSelect(e.id);
            }}
            className="flex h-7 w-full items-center justify-between px-6 text-left text-menu-fg hover:bg-menu-hover"
          >
            {e.label}
            {e.shortcut && <span className="text-menu-shortcut">{e.shortcut}</span>}
            {e.submenu && !back && <Icon name="chevron-right" size={14} className="text-menu-shortcut" />}
          </button>
        ),
      )}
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

export type SessionTab = { id: string; title: string; icon: IconName; unread?: boolean };

export type TitleBarProps = {
  onMenuAction?: (a: AppMenuAction) => void;
  /** name of the open hosts file (local CSV) */
  fileName: string;
  /** hosts changed since the file was opened/saved */
  dirty?: boolean;
  /** "hosts" | "sftp" | session id */
  active: string;
  sessions: SessionTab[];
  onHostsClick?: () => void;
  onFileAction?: (a: HostsFileAction) => void;
  onSftpClick?: () => void;
  onSessionClick?: (id: string) => void;
  onSessionClose?: (id: string) => void;
  onNewTab?: () => void;
  /** shown only on terminal tabs: toggles the terminal side panel */
  sidePanel?: { open: boolean; onToggle: () => void };
  onNotifications?: () => void;
  onMinimize?: () => void;
  onMaximize?: () => void;
  onClose?: () => void;
};

const noDrag = { WebkitAppRegion: "no-drag" } as CSSProperties;

/** Session tab: icon + title; the active one is highlighted and shows × in place of the icon (as in Termius). */
function SessionTabButton({ tab, active, onClick, onClose }: { tab: SessionTab; active: boolean; onClick?: () => void; onClose?: () => void }) {
  return (
    <div
      role="tab"
      aria-selected={active}
      tabIndex={0}
      title={tab.title}
      onClick={onClick}
      onKeyDown={(e) => e.key === "Enter" && onClick?.()}
      onAuxClick={(e) => e.button === 1 && onClose?.()}
      className={`group flex h-[26px] min-w-[120px] shrink cursor-pointer items-center gap-2 rounded-md pr-3 pl-1.5 text-sm font-semibold ${
        active ? "w-[230px] bg-accent text-accent-light" : "w-[180px] bg-tab-secondary text-fg-card-sub hover:bg-tab"
      }`}
    >
      <button
        aria-label={`Fechar ${tab.title}`}
        onClick={(e) => {
          e.stopPropagation();
          onClose?.();
        }}
        className={`relative flex h-5 w-5 shrink-0 items-center justify-center rounded ${active ? "hover:bg-white/10" : "bg-tab"}`}
      >
        {/* inactive: kind icon, × on hover. active: always × */}
        <Icon name="close" size={14} className={active ? "" : "hidden group-hover:block"} />
        {!active && <Icon name={tab.icon} size={14} className="group-hover:hidden" />}
        {!active && tab.unread && <span className="absolute -top-0.5 -right-0.5 h-[7px] w-[7px] rounded-full bg-[#e9a23b] group-hover:hidden" />}
      </button>
      <span className="truncate">{tab.title}</span>
    </div>
  );
}

export function TitleBar(p: TitleBarProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [fileOpen, setFileOpen] = useState(false);
  const burger = useRef<HTMLButtonElement>(null);
  const fileChevron = useRef<HTMLButtonElement>(null);
  const hostsActive = p.active === "hosts";
  return (
    <header className="relative flex h-[51px] shrink-0 items-center border-b border-border bg-titlebar" style={{ WebkitAppRegion: "drag" } as CSSProperties}>
      <div className="flex min-w-0 items-center" role="tablist" style={noDrag}>
        <button
          ref={burger}
          aria-label="Menu"
          aria-expanded={menuOpen}
          onClick={() => setMenuOpen((o) => !o)}
          className="ml-[10px] flex h-7 w-7 shrink-0 items-center justify-center rounded text-icon-titlebar hover:bg-white/5"
        >
          <Icon name="menu" size={20} />
        </button>

        {/* Hosts tab: the local hosts file (CSV). The ▾ menu only shows while the tab is active. */}
        <div className="relative ml-[7px] flex h-[26px] shrink-0 gap-0.5">
          <button
            role="tab"
            aria-selected={hostsActive}
            onClick={p.onHostsClick}
            title={p.fileName}
            className={`flex items-center gap-[7px] pr-2.5 pl-2 text-sm font-semibold ${hostsActive ? "rounded-l-md bg-tab" : "rounded-md bg-tab-secondary text-fg-card-sub hover:bg-tab"}`}
          >
            <Icon name="file" size={16} />
            <span className="max-w-[160px] truncate">{p.fileName}</span>
            {p.dirty && <span aria-label="alterações não salvas" className="h-[7px] w-[7px] rounded-full bg-accent-light" />}
          </button>
          {hostsActive && (
            <button
              ref={fileChevron}
              aria-label="Arquivo de hosts"
              aria-expanded={fileOpen}
              onClick={() => setFileOpen((o) => !o)}
              className={`flex w-[29px] items-center justify-center rounded-r-md ${fileOpen ? "bg-input" : "bg-tab"}`}
            >
              <Icon name={fileOpen ? "chevron-up" : "chevron-down"} size={16} />
            </button>
          )}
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
        <button
          role="tab"
          aria-selected={p.active === "sftp"}
          onClick={p.onSftpClick}
          className={`ml-[7px] flex h-[26px] shrink-0 items-center gap-2 rounded-md pr-3.5 pl-[9px] text-sm font-semibold ${
            p.active === "sftp" ? "bg-tab" : "bg-tab-secondary hover:bg-tab"
          }`}
        >
          <Icon name="folder" size={16} />
          SFTP
        </button>

        {/* session tabs */}
        {p.sessions.length > 0 && <span className="mx-[7px] h-[22px] w-px shrink-0 bg-tab" />}
        <div className="flex min-w-0 gap-[7px]">
          {p.sessions.map((t) => (
            <SessionTabButton key={t.id} tab={t} active={p.active === t.id} onClick={() => p.onSessionClick?.(t.id)} onClose={() => p.onSessionClose?.(t.id)} />
          ))}
        </div>

        <button aria-label="Nova aba" title="Nova aba (terminal local)" onClick={p.onNewTab} className="ml-[9px] flex h-7 w-7 shrink-0 items-center justify-center rounded text-icon-titlebar hover:bg-white/5">
          <Icon name="plus" size={18} />
        </button>
      </div>

      <div className="ml-auto mr-[8px] flex shrink-0 items-center pl-4" style={noDrag}>
        <WinButton icon="bell" label="Notificações" onClick={p.onNotifications} />
        {p.sidePanel && (
          <button
            aria-label="Painel lateral"
            aria-pressed={p.sidePanel.open}
            title="Painel lateral"
            onClick={p.sidePanel.onToggle}
            className={`flex h-8 w-[35px] items-center justify-center rounded hover:bg-white/5 ${p.sidePanel.open ? "text-fg" : "text-icon-titlebar"}`}
          >
            <Icon name="panel-right" size={18} />
          </button>
        )}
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
