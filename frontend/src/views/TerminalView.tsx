import { useEffect, useRef, useState } from "react";
import { Terminal } from "@xterm/xterm";
import { FitAddon } from "@xterm/addon-fit";
import "@xterm/xterm/css/xterm.css";
import { actions } from "../actions";
import { Icon, type IconName } from "../icons/Icon";
import { useAppState } from "../data/appStore";
import { clearTerminalBuffer, subscribeTerminalData, terminalBuffer } from "../data/terminalStore";
import { TERMINAL_FONTS, TERMINAL_THEMES, terminalSettings, useTerminalSettings, type TerminalTheme } from "../data/terminalSettings";
import { invoke } from "../platform";
import { toast } from "../components/Toast";
import type { TerminalInfo } from "../../../shared/types";
import { useSyncExternalStore } from "react";

const STATUS_LABEL: Record<TerminalInfo["status"], string> = {
  connecting: "Conectando…",
  connected: "Conectado",
  closed: "Encerrado",
  error: "Erro",
};

/* ---------------------------------------------------------------------------
 * Commands typed per session (client-side history). Only printable characters
 * are accumulated; a carriage return commits the line, any other control
 * character discards it — so the list always matches what was actually typed.
 * ------------------------------------------------------------------------- */
const historyBySession = new Map<string, string[]>();
const historyListeners = new Set<() => void>();
function rememberCommand(sessionId: string, line: string) {
  const trimmed = line.trim();
  if (!trimmed) return;
  const list = historyBySession.get(sessionId) ?? [];
  const next = [...list.filter((item) => item !== trimmed), trimmed].slice(-100);
  historyBySession.set(sessionId, next);
  historyListeners.forEach((listener) => listener());
}
/** Stable snapshots and subscribe: useSyncExternalStore requires cached references,
 * otherwise an empty history re-renders in a loop (new array every call). */
const EMPTY_HISTORY: string[] = [];
function subscribeHistory(listener: () => void) {
  historyListeners.add(listener);
  return () => historyListeners.delete(listener);
}
function useHistory(sessionId: string): string[] {
  return useSyncExternalStore(
    subscribeHistory,
    () => historyBySession.get(sessionId) ?? EMPTY_HISTORY,
    () => EMPTY_HISTORY,
  );
}

/**
 * Real terminal (xterm.js) bound to a backend session, with the design's side
 * panel: quick actions, snippets from the local vault, typed-command history
 * and appearance (theme, font, size).
 */
export function TerminalView({ session, panelOpen }: { session: TerminalInfo; panelOpen: boolean }) {
  const { theme, fontFamily, fontSize, scrollback } = useTerminalSettings();
  const xterm = useRef<Terminal | null>(null);
  return (
    <div className="flex min-h-0 flex-1 flex-col" style={{ background: theme.background }}>
      <div className="relative min-h-0 flex-1">
        <XtermSession key={session.id} session={session} xterm={xterm} theme={theme} fontFamily={fontFamily} fontSize={fontSize} scrollback={scrollback} />
        {session.status === "connecting" && (
          <div className="pointer-events-none absolute top-3 right-3 flex items-center gap-2 rounded-md bg-black/60 px-3 py-1.5 text-xs text-fg">
            <span className="h-2 w-2 animate-pulse rounded-full bg-[#d1b878]" />
            {STATUS_LABEL.connecting}
          </div>
        )}
      </div>
      {panelOpen && <TerminalPanel session={session} xterm={xterm} theme={theme} fontFamily={fontFamily} fontSize={fontSize} />}
      <footer className="flex h-7 shrink-0 items-center gap-2 border-t border-border bg-surface px-3 text-[11px] text-fg-secondary">
        <span className={`h-2 w-2 rounded-full ${session.status === "connected" ? "bg-[#65a773]" : session.status === "error" ? "bg-[#bd6666]" : session.status === "connecting" ? "animate-pulse bg-[#d1b878]" : "bg-fg-muted"}`} />
        <span className="truncate">{session.title} · {STATUS_LABEL[session.status]}</span>
        <span className="ml-auto">RemoteSSH · dados de sessão apenas locais</span>
      </footer>
    </div>
  );
}

function XtermSession({ session, xterm, theme, fontFamily, fontSize, scrollback }: { session: TerminalInfo; xterm: React.RefObject<Terminal | null>; theme: TerminalTheme; fontFamily: string; fontSize: number; scrollback: number }) {
  const container = useRef<HTMLDivElement>(null);
  const fit = useRef<FitAddon | null>(null);

  useEffect(() => {
    if (!container.current) return;
    const terminal = new Terminal({
      allowProposedApi: true,
      cursorBlink: true,
      cursorStyle: "bar",
      scrollback, // creation-only: xterm cannot resize the buffer live; applied on the next tab
    });
    const fitAddon = new FitAddon();
    terminal.loadAddon(fitAddon);
    terminal.open(container.current);
    xterm.current = terminal;
    fit.current = fitAddon;
    fitAddon.fit();
    terminal.write(terminalBuffer(session.id));
    terminal.focus();

    let typed = "";
    const dataSub = subscribeTerminalData((event) => {
      if (event.sessionId !== session.id) return;
      terminal.write(event.data);
      for (const char of event.data) {
        const code = char.codePointAt(0) ?? 0;
        if (char === "\r" || char === "\n") {
          rememberCommand(session.id, typed);
          typed = "";
        } else if (code >= 32) {
          typed += char;
        } else if (code !== 127) {
          typed = "";
        }
      }
    });
    const inputSub = terminal.onData((data) => {
      void invoke("terminal:write", { sessionId: session.id, data }).catch((error) => toast(error instanceof Error ? error.message : String(error), true));
    });
    const resizeSub = terminal.onResize(({ cols, rows }) => {
      void invoke("terminal:resize", { sessionId: session.id, cols, rows }).catch(() => undefined);
    });
    const observer = new ResizeObserver(() => {
      requestAnimationFrame(() => fitAddon.fit());
    });
    observer.observe(container.current);
    return () => {
      observer.disconnect();
      dataSub();
      inputSub.dispose();
      resizeSub.dispose();
      terminal.dispose();
      xterm.current = null;
      fit.current = null;
    };
  }, [session.id, xterm]);

  // appearance applies live
  useEffect(() => {
    const terminal = xterm.current;
    if (!terminal) return;
    terminal.options.theme = {
      background: theme.background,
      foreground: theme.foreground,
      cursor: theme.cursor,
      cursorAccent: theme.background,
      selectionBackground: theme.accent,
    };
    terminal.options.fontFamily = `"${fontFamily}", "DejaVu Sans Mono", "Liberation Mono", monospace`;
    terminal.options.fontSize = fontSize;
    requestAnimationFrame(() => fit.current?.fit());
  }, [theme, fontFamily, fontSize, xterm]);

  return <div ref={container} className="h-full min-h-0 w-full px-1" aria-label={`Terminal ${session.title}`} data-session={session.id} />;
}

type PanelTab = "actions" | "snippets" | "history" | "themes";
const PANEL_TABS: { id: PanelTab; icon: IconName; label: string }[] = [
  { id: "actions", icon: "rocket", label: "Ações rápidas" },
  { id: "snippets", icon: "braces", label: "Snippets" },
  { id: "history", icon: "clock", label: "Histórico" },
  { id: "themes", icon: "palette", label: "Aparência" },
];

function TerminalPanel({ session, xterm, theme, fontFamily, fontSize }: { session: TerminalInfo; xterm: React.RefObject<Terminal | null>; theme: TerminalTheme; fontFamily: string; fontSize: number }) {
  const [tab, setTab] = useState<PanelTab>("snippets");
  return (
    <aside className="my-[2px] mr-3 mb-3 flex w-[296px] shrink-0 flex-col overflow-hidden rounded-[13px] bg-surface text-fg">
      <div role="tablist" className="flex gap-2.5 px-3 pt-3 pb-2">
        {PANEL_TABS.map((t) => (
          <button
            key={t.id}
            role="tab"
            aria-selected={tab === t.id}
            aria-label={t.label}
            title={t.label}
            onClick={() => setTab(t.id)}
            className={`flex h-[30px] w-[30px] items-center justify-center rounded-lg ${tab === t.id ? "bg-accent text-accent-light" : "text-fg-secondary hover:bg-hover hover:text-fg"}`}
          >
            <Icon name={t.icon} size={17} />
          </button>
        ))}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-3">
        {tab === "themes" && <ThemesTab theme={theme} fontFamily={fontFamily} fontSize={fontSize} />}
        {tab === "history" && <HistoryTab session={session} />}
        {tab === "snippets" && <SnippetsTab session={session} />}
        {tab === "actions" && <QuickActions session={session} xterm={xterm} />}
      </div>
    </aside>
  );
}

function PanelEmpty({ icon, text, action, onAction }: { icon: IconName; text: string; action?: string; onAction?: () => void }) {
  return (
    <div className="flex flex-col items-center gap-3 pt-10 text-center text-sm text-fg-secondary">
      <span className="flex h-11 w-11 items-center justify-center rounded-xl border border-border-empty bg-empty-tile text-fg">
        <Icon name={icon} size={18} />
      </span>
      {text}
      {action && (
        <button onClick={onAction} className="h-7 rounded-md bg-button px-3 font-semibold text-fg hover:bg-input">
          {action}
        </button>
      )}
    </div>
  );
}

function PanelRow({ icon, label, onClick, danger }: { icon: IconName; label: string; onClick: () => void; danger?: boolean }) {
  return (
    <button onClick={onClick} className={`flex h-9 w-full items-center gap-3 rounded-lg px-2.5 text-left text-sm font-medium hover:bg-hover ${danger ? "text-[#f2a0a0]" : ""}`}>
      <Icon name={icon} size={16} />
      {label}
    </button>
  );
}

function QuickActions({ session, xterm }: { session: TerminalInfo; xterm: React.RefObject<Terminal | null> }) {
  const { state } = useAppState();
  const host = session.hostId ? state.hosts.find((item) => item.id === session.hostId) : undefined;
  const clearScreen = () => {
    // clears the local view (viewport + scrollback shown here) without sending
    // anything to the remote shell
    xterm.current?.clear();
    clearTerminalBuffer(session.id);
    xterm.current?.focus();
  };
  return (
    <div className="flex flex-col gap-0.5 pt-1">
      <PanelRow icon="close" label="Clear screen" onClick={clearScreen} />
      <PanelRow icon="terminal" label="New local terminal" onClick={actions.openLocalTerminal} />
      {session.kind === "ssh" && host && <PanelRow icon="folder" label="Open SFTP" onClick={() => void actions.connectSftp(host)} />}
      <PanelRow icon="trash" label="Close tab" danger onClick={() => actions.closeTab(session.id)} />
    </div>
  );
}

function SnippetsTab({ session }: { session: TerminalInfo }) {
  const { state } = useAppState();
  if (!state.snippets.length) {
    return <PanelEmpty icon="braces" text="Nenhum snippet ainda." action="New snippet" onAction={actions.newSnippet} />;
  }
  return (
    <div className="flex flex-col gap-0.5 pt-1">
      {state.snippets.map((snippet) => (
        <div key={snippet.id} className="group flex items-center gap-1">
          <button
            title={`${snippet.command}\nClique para enviar ao terminal`}
            onClick={() => actions.runSnippetInSession(snippet, session.id, session.status === "connected")}
            className="min-w-0 flex-1 truncate rounded-lg px-2.5 py-2 text-left text-sm hover:bg-hover"
          >
            {snippet.label}
          </button>
          <button aria-label={`Editar ${snippet.label}`} onClick={() => actions.editSnippet(snippet)} className="flex h-7 w-7 shrink-0 items-center justify-center rounded text-fg-secondary opacity-0 group-hover:opacity-100 hover:bg-hover hover:text-fg">
            <Icon name="pencil" size={14} />
          </button>
        </div>
      ))}
      <button onClick={actions.newSnippet} className="mt-1 flex h-8 items-center gap-2 self-start rounded-md px-2.5 text-[13px] text-fg-secondary hover:text-fg">
        <Icon name="plus" size={14} />
        New snippet
      </button>
    </div>
  );
}

function HistoryTab({ session }: { session: TerminalInfo }) {
  const history = useHistory(session.id);
  const send = (command: string) => {
    void invoke("terminal:write", { sessionId: session.id, data: command }).catch(() => undefined);
  };
  if (!history.length) return <PanelEmpty icon="clock" text="Os comandos digitados nesta aba aparecem aqui." />;
  return (
    <div className="flex flex-col gap-0.5 pt-1">
      {[...history].reverse().map((command) => (
        <button
          key={command}
          title="Clique para escrever no terminal"
          onClick={() => send(command)}
          className="truncate rounded-lg px-2.5 py-2 text-left font-mono text-[13px] hover:bg-hover"
        >
          {command}
        </button>
      ))}
    </div>
  );
}

function ThemesTab({ theme, fontFamily, fontSize }: { theme: TerminalTheme; fontFamily: string; fontSize: number }) {
  const [fontOpen, setFontOpen] = useState(false);
  return (
    <>
      <button onClick={() => setFontOpen((o) => !o)} aria-expanded={fontOpen} className="flex h-11 w-full items-center justify-between px-1 text-sm text-fg-secondary hover:text-fg">
        Font
        <Icon name={fontOpen ? "chevron-down" : "chevron-right"} size={16} />
      </button>
      {fontOpen && (
        <div className="mb-2 flex flex-col gap-2 px-1">
          <select
            aria-label="Fonte"
            value={fontFamily}
            onChange={(e) => terminalSettings.set({ fontFamily: e.target.value })}
            className="h-9 rounded-lg border border-border-empty bg-transparent px-2.5 text-sm text-fg outline-none focus:border-accent-ring [&>option]:bg-surface"
          >
            {TERMINAL_FONTS.map((f) => (
              <option key={f}>{f}</option>
            ))}
          </select>
          <div className="flex items-center justify-between text-sm">
            <span className="text-fg-secondary">Size</span>
            <div className="flex items-center gap-1">
              <button aria-label="Diminuir fonte" onClick={() => terminalSettings.set({ fontSize: fontSize - 1 })} className="h-7 w-7 rounded-md bg-button font-semibold hover:bg-input">
                −
              </button>
              <span className="w-8 text-center tabular-nums">{fontSize}</span>
              <button aria-label="Aumentar fonte" onClick={() => terminalSettings.set({ fontSize: fontSize + 1 })} className="h-7 w-7 rounded-md bg-button font-semibold hover:bg-input">
                +
              </button>
            </div>
          </div>
        </div>
      )}
      <div className="mb-3 h-px bg-border" />
      <h3 className="mb-2 px-1 text-sm text-fg-secondary">Themes</h3>
      <div className="flex flex-col gap-1.5">
        {TERMINAL_THEMES.map((t) => {
          const selected = t.id === theme.id;
          return (
            <button
              key={t.id}
              aria-pressed={selected}
              onClick={() => terminalSettings.set({ themeId: t.id })}
              className={`flex items-center gap-3 rounded-[10px] p-1 text-left ${selected ? "bg-hover" : "hover:bg-hover/60"}`}
            >
              <ThemePreview t={t} selected={selected} />
              <span className="flex flex-col">
                <span className={`text-[15px] font-medium ${selected ? "text-accent-light" : "text-fg-card-sub"}`}>{t.name}</span>
                <span className="text-xs text-fg-muted">{t.kind === "dark" ? "Dark" : "Light"}</span>
              </span>
            </button>
          );
        })}
      </div>
    </>
  );
}

/** Small terminal picture: coloured bars like the Termius theme list. */
function ThemePreview({ t, selected }: { t: TerminalTheme; selected: boolean }) {
  const bar = (w: string, c: string, o = 1) => <span className="h-[5px] rounded-full" style={{ width: w, background: c, opacity: o }} />;
  return (
    <span
      className={`flex h-12 w-[72px] shrink-0 flex-col justify-center gap-[5px] rounded-md border px-2 ${selected ? "border-accent-ring" : "border-transparent"}`}
      style={{ background: t.background }}
    >
      {bar("100%", t.accent)}
      <span className="flex gap-1">
        {bar("60%", t.foreground, 0.55)}
        {bar("40%", t.foreground, 0.55)}
      </span>
      <span className="flex items-center gap-1">
        {bar("30%", t.accent, 0.8)}
        {bar("25%", t.foreground, 0.55)}
        {bar("12%", t.foreground, 0.55)}
        <span className="h-2 w-[2px]" style={{ background: t.cursor }} />
      </span>
    </span>
  );
}
