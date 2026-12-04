import { useEffect, useRef } from "react";
import { Terminal } from "@xterm/xterm";
import { FitAddon } from "@xterm/addon-fit";
import "@xterm/xterm/css/xterm.css";
import { actions } from "../actions";
import { Icon } from "../icons/Icon";
import { useAppState } from "../data/appStore";
import { setActiveTerminal, subscribeTerminalData, terminalBuffer, useTerminalState } from "../data/terminalStore";
import { invoke } from "../platform";
import { toast } from "../components/Toast";
import type { TerminalInfo } from "../../../shared/types";

function TerminalView({ session, active }: { session: TerminalInfo; active: boolean }) {
  const container = useRef<HTMLDivElement>(null);
  const xterm = useRef<Terminal | null>(null);
  const fit = useRef<FitAddon | null>(null);
  const { state } = useAppState();

  useEffect(() => {
    if (!container.current) return;
    const terminal = new Terminal({
      allowProposedApi: true,
      cursorBlink: true,
      cursorStyle: "bar",
      fontFamily: state.settings.terminalFontFamily,
      fontSize: state.settings.terminalFontSize,
      scrollback: state.settings.terminalScrollback,
      theme: { background: "#111312", foreground: "#ecedec", cursor: "#f8edd9", selectionBackground: "#315843" },
    });
    const fitAddon = new FitAddon();
    terminal.loadAddon(fitAddon);
    terminal.open(container.current);
    xterm.current = terminal;
    fit.current = fitAddon;
    fitAddon.fit();
    terminal.write(terminalBuffer(session.id));
    terminal.focus();
    const dataSub = subscribeTerminalData((event) => {
      if (event.sessionId === session.id) terminal.write(event.data);
    });
    const inputSub = terminal.onData((data) => {
      void invoke("terminal:write", { sessionId: session.id, data }).catch((error) => toast(error instanceof Error ? error.message : String(error), true));
    });
    const resizeSub = terminal.onResize(({ cols, rows }) => {
      void invoke("terminal:resize", { sessionId: session.id, cols, rows }).catch(() => undefined);
    });
    const observer = new ResizeObserver(() => {
      if (active) requestAnimationFrame(() => fitAddon.fit());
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
  }, [session.id]);

  useEffect(() => {
    if (!active) return;
    const frame = requestAnimationFrame(() => {
      fit.current?.fit();
      xterm.current?.focus();
    });
    return () => cancelAnimationFrame(frame);
  }, [active]);

  return <div ref={container} className={`h-full min-h-0 w-full ${active ? "block" : "hidden"}`} aria-label={`Terminal ${session.title}`} />;
}

export function TerminalPage() {
  const { terminals, activeId } = useTerminalState();
  const active = terminals.find((terminal) => terminal.id === activeId);
  return <div className="flex min-h-0 flex-1 flex-col bg-titlebar">
    <div className="flex h-11 shrink-0 items-center gap-1 overflow-x-auto border-b border-border bg-titlebar px-2">
      <button onClick={actions.backToLibrary} className="mr-2 flex h-7 items-center gap-2 rounded-md px-2 text-xs text-fg-secondary hover:bg-input hover:text-fg"><Icon name="chevron-right" className="rotate-180" size={14} />Hosts</button>
      {terminals.map((terminal) => <div key={terminal.id} className={`flex h-8 min-w-36 max-w-56 items-center rounded-md ${terminal.id === activeId ? "bg-input" : "bg-tab-secondary"}`}><button onClick={() => setActiveTerminal(terminal.id)} className="flex min-w-0 flex-1 items-center gap-2 px-3 text-left text-xs"><span className={`h-2 w-2 shrink-0 rounded-full ${terminal.status === "connected" ? "bg-[#65a773]" : terminal.status === "error" ? "bg-[#bd6666]" : terminal.status === "connecting" ? "animate-pulse bg-[#d1b878]" : "bg-fg-muted"}`} /><span className="truncate">{terminal.title}</span></button><button aria-label={`Close ${terminal.title}`} onClick={() => void actions.closeTerminal(terminal.id)} className="mr-1 flex h-6 w-6 items-center justify-center rounded text-fg-secondary hover:bg-button hover:text-fg"><Icon name="win-close" size={13} /></button></div>)}
      <button onClick={actions.newTab} aria-label="New local terminal" className="ml-1 flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-fg-secondary hover:bg-input"><Icon name="plus" size={16} /></button>
    </div>
    <div className="relative min-h-0 flex-1">{terminals.map((terminal) => <TerminalView key={terminal.id} session={terminal} active={terminal.id === activeId} />)}{!terminals.length && <div className="flex h-full items-center justify-center text-sm text-fg-secondary">Nenhuma sessão aberta.</div>}</div>
    <footer className="flex h-7 shrink-0 items-center border-t border-border bg-surface px-3 text-[11px] text-fg-secondary"><span className="mr-2 h-2 w-2 rounded-full bg-accent-hover" />{active ? `${active.title} · ${active.status}` : "Disconnected"}<span className="ml-auto">RemoteSSH · local session data</span></footer>
  </div>;
}
