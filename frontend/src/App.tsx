import { Component, Suspense, lazy, useEffect, useState, type ComponentType, type ErrorInfo, type ReactNode } from "react";
import { actions } from "./actions";
import { Sidebar, NAV, type Section } from "./components/Sidebar";
import { TitleBar, type AppMenuAction, type HostsFileAction } from "./components/TitleBar";
import { Toaster } from "./components/Toast";
import { AppModals } from "./components/AppModals";
import { HostKeyPrompt } from "./components/HostKeyPrompt";
import { initializeAppStore, useAppState } from "./data/appStore";
import { initializeForwardingStore } from "./data/forwardingStore";
import { initializeTerminalStore, showLibrary, useTerminalState } from "./data/terminalStore";
import { HostsPage } from "./pages/HostsPage";
import { KeychainPage, KnownHostsPage, PortForwardingPage, SnippetsPage } from "./pages/VaultPages";
import { LogsPage } from "./pages/LogsPage";
import { SftpPage } from "./pages/SftpPage";
import { SettingsPage } from "./pages/SettingsPage";

const TerminalPage = lazy(() => import("./pages/TerminalPage").then((module) => ({ default: module.TerminalPage })));
const PAGES: Record<Section, ComponentType> = { hosts: HostsPage, keychain: KeychainPage, "port-forwarding": PortForwardingPage, snippets: SnippetsPage, "known-hosts": KnownHostsPage, logs: LogsPage };
const FILE_ACTIONS: Record<HostsFileAction, () => unknown> = { open: actions.openHostsFile, save: actions.saveHostsFile, import: actions.importHostsCsv, export: actions.exportHostsCsv, template: actions.downloadCsvTemplate };
const fromHash = (): Section => { const hash = window.location.hash.slice(1) as Section; return NAV.some((item) => item.id === hash) ? hash : "hosts"; };

class ErrorBoundary extends Component<{ children: ReactNode }, { error?: Error }> {
  state: { error?: Error } = {};
  static getDerivedStateFromError(error: Error) { return { error }; }
  componentDidCatch(error: Error, info: ErrorInfo) { console.error("RemoteSSH renderer error", error, info.componentStack); }
  render() {
    if (this.state.error) return <div className="flex h-full flex-col items-center justify-center gap-3 bg-content p-8 text-center"><h1 className="text-lg font-semibold">A interface encontrou um erro</h1><p className="max-w-lg text-sm text-fg-secondary">Nenhuma credencial foi exposta. Recarregue a interface; se o problema persistir, feche o app e envie o erro ao responsável pelo suporte.</p><pre className="max-w-xl overflow-auto rounded-lg bg-surface p-3 text-xs text-[#e4a6a6] select-text">{this.state.error.message}</pre><button onClick={() => window.location.reload()} className="rounded-lg bg-accent px-4 py-2 text-sm">Reload</button></div>;
    return this.props.children;
  }
}

export default function App() {
  const [section, setSection] = useState<Section>(fromHash);
  const { state } = useAppState();
  const { view } = useTerminalState();
  useEffect(() => { initializeAppStore(); initializeTerminalStore(); initializeForwardingStore(); }, []);
  useEffect(() => { window.location.hash = section; }, [section]);
  useEffect(() => {
    const onHash = () => setSection(fromHash());
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!event.ctrlKey || event.altKey) return;
      const key = event.key.toLowerCase();
      const run: Record<string, () => unknown> = { l: actions.openLocalTerminal, "1": () => { showLibrary(); setSection("hosts"); }, "2": actions.openSftp, o: actions.openHostsFile, s: actions.saveHostsFile, ",": actions.appMenu.bind(null, "settings") };
      const fn = run[key];
      if (fn) { event.preventDefault(); void fn(); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  const navigate = (next: Section) => { showLibrary(); setSection(next); };
  const onMenuAction = (action: AppMenuAction) => {
    const map: Partial<Record<AppMenuAction, () => unknown>> = { hosts: () => navigate("hosts"), sftp: actions.openSftp, "open-hosts-file": actions.openHostsFile, "save-hosts-file": actions.saveHostsFile, "import-csv": actions.importHostsCsv, "export-csv": actions.exportHostsCsv, "new-local-terminal": actions.openLocalTerminal, "new-serial-connection": actions.openSerial };
    if (map[action]) void map[action]!(); else actions.appMenu(action);
  };
  const Page = PAGES[section];
  const fileName = state.hostsFilePath?.split(/[\\/]/).pop() || "hosts.csv";
  return <ErrorBoundary><div className="flex h-full min-w-[960px] flex-col">
    <TitleBar onMenuAction={onMenuAction} fileName={fileName} dirty={state.dirty} onHostsClick={() => navigate("hosts")} onFileAction={(action) => void FILE_ACTIONS[action]()} onSftpClick={actions.openSftp} onNewTab={actions.newTab} onNotifications={actions.notifications} onMinimize={actions.minimize} onMaximize={actions.maximize} onClose={actions.close} />
    <div className="flex min-h-0 flex-1">{view === "library" && <Sidebar active={section} onNavigate={navigate} />}<main className="relative flex min-w-0 flex-1 flex-col bg-content">{view === "library" ? <Page /> : view === "terminal" ? <Suspense fallback={<div className="flex flex-1 items-center justify-center text-sm text-fg-secondary">Carregando terminal…</div>}><TerminalPage /></Suspense> : view === "sftp" ? <SftpPage /> : <SettingsPage />}</main></div>
    <AppModals /><HostKeyPrompt /><Toaster />
  </div></ErrorBoundary>;
}
