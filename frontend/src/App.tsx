import { Component, useEffect, useState, type ComponentType, type ErrorInfo, type ReactNode } from "react";
import { actions } from "./actions";
import { Sidebar, NAV, type Section } from "./components/Sidebar";
import { TitleBar, type AppMenuAction, type HostsFileAction, type SessionTab } from "./components/TitleBar";
import type { IconName } from "./icons/Icon";
import { Toaster } from "./components/Toast";
import { AppModals } from "./components/AppModals";
import { HostKeyPrompt } from "./components/HostKeyPrompt";
import { initializeAppStore, useAppState } from "./data/appStore";
import { initializeForwardingStore } from "./data/forwardingStore";
import { activateTab, activeTab, initializeTerminalStore, useTerminalState } from "./data/terminalStore";
import { SerialView } from "./views/SerialView";
import { TerminalView } from "./views/TerminalView";
import { HostsPage } from "./pages/HostsPage";
import { KeychainPage, KnownHostsPage, PortForwardingPage, SnippetsPage } from "./pages/VaultPages";
import { LogsPage } from "./pages/LogsPage";
import { SftpPage } from "./pages/SftpPage";
import { SettingsPage } from "./pages/SettingsPage";
import type { TerminalKind } from "../../shared/types";

const PAGES: Record<Section, ComponentType> = {
  hosts: HostsPage,
  keychain: KeychainPage,
  "port-forwarding": PortForwardingPage,
  snippets: SnippetsPage,
  "known-hosts": KnownHostsPage,
  logs: LogsPage,
};

const FILE_ACTIONS: Record<HostsFileAction, () => void> = {
  open: actions.openHostsFile,
  save: actions.saveHostsFile,
  import: actions.importHostsCsv,
  export: actions.exportHostsCsv,
  template: actions.downloadCsvTemplate,
};

const TAB_ICON: Record<TerminalKind, IconName> = { local: "terminal", ssh: "server", telnet: "telnet", serial: "serial" };

const fromHash = (): Section => {
  const h = window.location.hash.slice(1) as Section;
  return NAV.some((n) => n.id === h) ? h : "hosts";
};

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
  const { state, loadError } = useAppState();
  const { terminals, view, sftp, pendingSerial, unread } = useTerminalState();
  const [panelOpen, setPanelOpen] = useState(true);

  useEffect(() => {
    initializeAppStore();
    initializeTerminalStore();
    initializeForwardingStore();
  }, []);

  const active = activeTab();
  const session = terminals.find((x) => x.id === active);
  const serialForm = view === "serial" && active === pendingSerial;

  const showHosts = () => {
    activateTab("hosts");
    setSection("hosts");
  };

  const onMenuAction = (a: AppMenuAction) => {
    const map: Partial<Record<AppMenuAction, () => void>> = {
      hosts: showHosts,
      sftp: sftp ? () => activateTab("sftp") : actions.openSftp,
      settings: actions.appMenu.bind(null, "settings"),
      "open-hosts-file": actions.openHostsFile,
      "save-hosts-file": actions.saveHostsFile,
      "import-csv": actions.importHostsCsv,
      "export-csv": actions.exportHostsCsv,
      "new-local-terminal": actions.openLocalTerminal,
      "new-serial-connection": actions.openSerial,
    };
    (map[a] ?? (() => actions.appMenu(a)))();
  };

  // keep the section in the URL hash (#logs, #keychain…) so a reload stays on the same page
  useEffect(() => {
    if (activeTab() === "hosts") window.location.hash = section;
  }, [section, active]);

  // actions may point the user at a page via the hash (bell → #logs)
  useEffect(() => {
    const onHash = () => setSection(fromHash());
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  // shortcuts: Ctrl+L local terminal, Ctrl+1 hosts, Ctrl+2 SFTP, Ctrl+O open hosts file,
  // Ctrl+S save it, Ctrl+, settings, Ctrl+W close tab
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!e.ctrlKey || e.altKey || e.shiftKey) return;
      const run: Record<string, () => void> = {
        l: actions.openLocalTerminal,
        "1": showHosts,
        "2": sftp ? () => activateTab("sftp") : actions.openSftp,
        w: () => {
          if (active !== "hosts" && active !== "sftp" && active !== "settings") actions.closeTab(active);
        },
        o: actions.openHostsFile,
        s: actions.saveHostsFile,
        ",": actions.appMenu.bind(null, "settings"),
      };
      const fn = run[e.key.toLowerCase()];
      if (fn) {
        e.preventDefault();
        fn();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, sftp]);

  const Page = PAGES[section];
  const tabs: SessionTab[] = [
    ...(pendingSerial ? [{ id: pendingSerial, title: "Serial", icon: "serial" as IconName }] : []),
    ...terminals.map((x) => ({ id: x.id, title: x.title, icon: TAB_ICON[x.kind], unread: unread.includes(x.id) })),
  ];
  const fileName = state.hostsFilePath?.split(/[\\/]/).pop() || "hosts.csv";
  return (
    <ErrorBoundary>
      <div className="flex h-full min-w-[960px] flex-col">
        <TitleBar
          onMenuAction={onMenuAction}
          fileName={fileName}
          dirty={state.dirty}
          active={active}
          sessions={tabs}
          onHostsClick={showHosts}
          onFileAction={(a) => FILE_ACTIONS[a]()}
          onSftpClick={() => (sftp ? activateTab("sftp") : actions.openSftp())}
          onSessionClick={(id) => activateTab(id)}
          onSessionClose={actions.closeTab}
          sidePanel={session ? { open: panelOpen, onToggle: () => setPanelOpen((o) => !o) } : undefined}
          onNewTab={actions.newTab}
          onNotifications={actions.notifications}
          onMinimize={actions.minimize}
          onMaximize={actions.maximize}
          onClose={actions.close}
        />
        {loadError && (
          <div className="flex h-9 shrink-0 items-center justify-center bg-[#3a1d1d] px-4 text-xs text-[#f2a0a0]">
            Falha ao carregar o estado local: {loadError}
          </div>
        )}
        {serialForm && (
          <main className="flex min-h-0 flex-1 flex-col">
            <SerialView key={active} sessionId={active} />
          </main>
        )}
        {session && (
          <main className="flex min-h-0 flex-1 flex-col">
            <TerminalView key={session.id} session={session} panelOpen={panelOpen} />
          </main>
        )}
        {!session && !serialForm && view === "sftp" && <SftpPage />}
        {!session && !serialForm && view === "settings" && <SettingsPage />}
        {/* the hosts tab stays mounted while a session is in front, so search, view and selection are kept */}
        <div className={`min-h-0 flex-1 ${session || serialForm || view === "sftp" || view === "settings" ? "hidden" : "flex"}`}>
          <Sidebar active={section} onNavigate={setSection} />
          <main className="flex min-w-0 flex-1 flex-col bg-content">
            <Page key={section} />
          </main>
        </div>
        <AppModals />
        <HostKeyPrompt />
        <Toaster />
      </div>
    </ErrorBoundary>
  );
}
