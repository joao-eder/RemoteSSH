import { useState } from "react";
import { actions } from "../actions";
import { GhostButton, SecondaryButton, SplitButton } from "../components/Buttons";
import { CardGrid, EmptyState, SectionTitle, Toolbar, ViewMenu, type ViewMode } from "../components/Content";
import { Icon } from "../icons/Icon";
import { useAppState } from "../data/appStore";
import { initializeForwardingStore, useForwardingState } from "../data/forwardingStore";
import { shellHistory, useShellHistory, type ShellHistoryEntry } from "../data/shellHistory";
import { activeTab } from "../data/terminalStore";
import { invoke } from "../platform";
import { openModal } from "../data/uiStore";
import { toast } from "../components/Toast";

const commandTime = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short" });

/** Writes the command into the active terminal WITHOUT executing it: the user
 * reviews the line and presses Enter (safer than auto-running). */
function insertInActiveTerminal(command: string) {
  const sessionId = activeTab();
  if (sessionId === "hosts") {
    toast("Abra um terminal para inserir o comando.", true);
    return;
  }
  invoke("terminal:write", { sessionId, data: command })
    .then(() => toast("Comando inserido no terminal ativo — Enter para executar."))
    .catch((error) => toast(error instanceof Error ? error.message : String(error), true));
}

function copyCommand(command: string) {
  navigator.clipboard
    .writeText(command)
    .then(() => toast("Comando copiado."))
    .catch(() => toast("Não foi possível copiar.", true));
}

/** The Snippets screen's "Shell History" view: commands typed in terminal tabs,
 * newest first, with reuse/copy/delete per line (local only, no cloud). */
function ShellHistoryView({ query }: { query: string }) {
  const entries = useShellHistory();
  const q = query.trim().toLowerCase();
  const visible = q ? entries.filter((entry) => `${entry.command} ${entry.sessionTitle}`.toLowerCase().includes(q)) : [...entries].reverse();

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto pt-[19px] pr-[27px] pb-8 pl-8">
      <div className="flex items-center gap-4">
        <SectionTitle>Shell History</SectionTitle>
        {entries.length > 0 && (
          <button
            onClick={() => window.confirm("Limpar todo o histórico de comandos?") && shellHistory.clear()}
            className="rounded-md px-2 py-1 text-xs text-fg-secondary hover:bg-hover hover:text-fg"
          >
            Limpar histórico
          </button>
        )}
      </div>
      {visible.length === 0 ? (
        <EmptyState icon="clock" title="No history yet" description="Commands you type in terminal tabs appear here, saved only on this machine." />
      ) : (
        <div className="flex flex-col gap-[9px]">
          {visible.map((entry) => (
            <HistoryRow key={entry.id} entry={entry} />
          ))}
        </div>
      )}
    </div>
  );
}

function HistoryRow({ entry }: { entry: ShellHistoryEntry }) {
  return (
    <div className="group flex min-w-0 cursor-default items-center gap-[11px] rounded-[10px] bg-surface pr-2 pl-2 hover:bg-card-hover">
      <span className="flex h-[38px] w-[38px] shrink-0 items-center justify-center rounded-lg bg-accent">
        <Icon name="clock" size={20} />
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate font-mono text-sm leading-5">{entry.command}</span>
        <span className="truncate text-xs leading-4 text-fg-card-sub">
          {entry.sessionTitle || "terminal"} · {entry.at ? commandTime.format(new Date(entry.at)) : ""}
        </span>
      </span>
      <button
        aria-label={`Inserir no terminal: ${entry.command}`}
        title="Inserir no terminal ativo (não executa)"
        onClick={() => insertInActiveTerminal(entry.command)}
        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-fg-secondary opacity-0 group-hover:opacity-100 hover:bg-input hover:text-fg"
      >
        <Icon name="rocket" size={16} />
      </button>
      <button
        aria-label={`Copiar: ${entry.command}`}
        title="Copiar"
        onClick={() => copyCommand(entry.command)}
        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-fg-secondary opacity-0 group-hover:opacity-100 hover:bg-input hover:text-fg"
      >
        <Icon name="copy" size={16} />
      </button>
      <button
        aria-label={`Excluir do histórico: ${entry.command}`}
        title="Excluir do histórico"
        onClick={() => shellHistory.remove(entry.id)}
        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-fg-secondary opacity-0 group-hover:opacity-100 hover:bg-input hover:text-[#f2a0a0]"
      >
        <Icon name="trash" size={16} />
      </button>
    </div>
  );
}

function useView() {
  return useState<ViewMode>("grid");
}

function SearchInput({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder: string }) {
  return (
    <label className="flex h-8 w-[220px] items-center gap-2 rounded-lg bg-input px-2.5">
      <Icon name="search" size={14} className="text-fg-secondary" />
      <input value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} className="h-full w-full bg-transparent text-sm outline-none placeholder:text-fg-secondary" />
    </label>
  );
}

export function KeychainPage() {
  const [view, setView] = useView();
  const [query, setQuery] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const { state } = useAppState();
  const q = query.trim().toLowerCase();
  const credentials = state.credentials.filter((c) => `${c.label} ${c.username ?? ""} ${c.type}`.toLowerCase().includes(q));

  return (
    <>
      <Toolbar right={<ViewMenu view={view} onView={setView} />}>
        <SplitButton
          label="New key"
          onClick={actions.newKey}
          menu={[
            { id: "import", label: "Import key", icon: "key" },
            { id: "generate", label: "Generate key", icon: "key" },
          ]}
          onMenuSelect={(id) => (id === "generate" ? actions.generateKey() : actions.importKey())}
        />
        {searchOpen && <SearchInput value={query} onChange={setQuery} placeholder="Filtrar credenciais…" />}
        <button aria-label="Buscar" onClick={() => setSearchOpen((o) => !o)} className={`flex h-7 w-8 items-center justify-center rounded-md hover:bg-hover ${searchOpen ? "bg-hover" : "text-fg"}`}>
          <Icon name="search" size={18} />
        </button>
      </Toolbar>
      {credentials.length > 0 ? (
        <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto pt-[19px] pr-[27px] pb-8 pl-8">
          <SectionTitle>Keychain</SectionTitle>
          <CardGrid view={view}>
            {credentials.map((credential) => (
              <div key={credential.id} className="group flex min-w-0 cursor-default items-center gap-[11px] rounded-[10px] bg-surface pr-2 pl-2 hover:bg-card-hover">
                <span className="flex h-[38px] w-[38px] shrink-0 items-center justify-center rounded-lg bg-accent">
                  <Icon name={credential.type === "password" ? "lock" : "key"} size={20} />
                </span>
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate text-sm leading-5 font-semibold">{credential.label}</span>
                  <span className="truncate text-xs leading-4 text-fg-card-sub">
                    {credential.type === "password" ? "password" : "SSH key"}
                    {credential.username ? `, ${credential.username}` : ""}
                    {credential.fingerprint ? ` · ${credential.fingerprint}` : ""}
                  </span>
                </span>
                <button
                  aria-label={`Editar ${credential.label}`}
                  onClick={() => openModal({ type: "credential", credential })}
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-fg-secondary opacity-0 group-hover:opacity-100 hover:bg-input hover:text-fg"
                >
                  <Icon name="pencil" size={16} />
                </button>
                <button
                  aria-label={`Excluir ${credential.label}`}
                  onClick={() => actions.deleteCredential(credential)}
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-fg-secondary opacity-0 group-hover:opacity-100 hover:bg-input hover:text-[#f2a0a0]"
                >
                  <Icon name="trash" size={16} />
                </button>
              </div>
            ))}
          </CardGrid>
        </div>
      ) : (
        <EmptyState icon="key" title="Add credentials" description="Store your credentials to quick and securely access your servers." />
      )}
    </>
  );
}

export function PortForwardingPage() {
  const [view, setView] = useView();
  const { state } = useAppState();
  const { activeIds } = useForwardingState();
  initializeForwardingStore();
  const hostOf = (hostId: string) => state.hosts.find((host) => host.id === hostId);

  return (
    <>
      <Toolbar right={<ViewMenu view={view} onView={setView} />}>
        <SplitButton
          label="New forwarding"
          onClick={() => actions.newForwarding()}
          menu={[
            { id: "local", label: "Local forwarding", icon: "forward" },
            { id: "remote", label: "Remote forwarding", icon: "forward" },
            { id: "dynamic", label: "Dynamic forwarding", icon: "forward" },
          ]}
          onMenuSelect={(id) => actions.newForwarding(id as "local" | "remote" | "dynamic")}
        />
      </Toolbar>
      {state.forwardings.length > 0 ? (
        <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto pt-[19px] pr-[27px] pb-8 pl-8">
          <SectionTitle>Port Forwarding</SectionTitle>
          <CardGrid view={view}>
            {state.forwardings.map((forwarding) => {
              const host = hostOf(forwarding.hostId);
              const active = activeIds.has(forwarding.id);
              return (
                <div key={forwarding.id} className="group flex min-w-0 cursor-default items-center gap-[11px] rounded-[10px] bg-surface pr-2 pl-2 hover:bg-card-hover">
                  <span className={`flex h-[38px] w-[38px] shrink-0 items-center justify-center rounded-lg ${active ? "bg-accent-ring" : "bg-accent"}`}>
                    <Icon name="forward" size={20} />
                  </span>
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="truncate text-sm leading-5 font-semibold">{forwarding.label}</span>
                    <span className="truncate text-xs leading-4 text-fg-card-sub">
                      {forwarding.type} · {forwarding.bindAddress}:{forwarding.bindPort}
                      {forwarding.type !== "dynamic" ? ` → ${forwarding.targetAddress}:${forwarding.targetPort}` : " (SOCKS5)"}
                      {host ? ` · ${host.label}` : ""}
                    </span>
                  </span>
                  <button
                    aria-label={active ? `Parar ${forwarding.label}` : `Iniciar ${forwarding.label}`}
                    aria-pressed={active}
                    onClick={() => void actions.toggleForwarding(forwarding, active)}
                    className={`flex h-8 shrink-0 items-center gap-1.5 rounded-lg px-2 text-xs font-semibold hover:bg-input ${active ? "text-accent-light" : "text-fg-secondary"}`}
                  >
                    <span className={`h-2 w-2 rounded-full ${active ? "bg-[#65a773]" : "bg-fg-muted"}`} />
                    {active ? "Ativo" : "Parado"}
                  </button>
                  <button
                    aria-label={`Editar ${forwarding.label}`}
                    onClick={() => actions.editForwarding(forwarding)}
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-fg-secondary opacity-0 group-hover:opacity-100 hover:bg-input hover:text-fg"
                  >
                    <Icon name="pencil" size={16} />
                  </button>
                  <button
                    aria-label={`Excluir ${forwarding.label}`}
                    onClick={() => actions.deleteForwarding(forwarding)}
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-fg-secondary opacity-0 group-hover:opacity-100 hover:bg-input hover:text-[#f2a0a0]"
                  >
                    <Icon name="trash" size={16} />
                  </button>
                </div>
              );
            })}
          </CardGrid>
        </div>
      ) : (
        <EmptyState icon="forward" title="Set up port forwarding" description="Save port forwarding to access databases, web apps, and other services." />
      )}
    </>
  );
}

export function SnippetsPage() {
  const [view, setView] = useView();
  const [query, setQuery] = useState("");
  const [showHistory, setShowHistory] = useState(false);
  const { state } = useAppState();
  const q = query.trim().toLowerCase();
  const snippets = state.snippets.filter((s) => `${s.label} ${s.command} ${s.tags.join(" ")}`.toLowerCase().includes(q));

  return (
    <>
      <Toolbar right={showHistory ? undefined : <ViewMenu view={view} onView={setView} />}>
        <SplitButton
          label="New snippet"
          onClick={actions.newSnippet}
          menu={[
            { id: "snippet", label: "New snippet", icon: "braces" },
            { id: "package", label: "New snippet package", icon: "braces" },
          ]}
          onMenuSelect={(id) => (id === "package" ? actions.newSnippetPackage() : actions.newSnippet())}
        />
        <GhostButton icon="clock" label="Shell History" className={showHistory ? "bg-hover" : ""} onClick={() => setShowHistory((o) => !o)} />
        <SearchInput value={query} onChange={setQuery} placeholder={showHistory ? "Filtrar comandos…" : "Filtrar snippets…"} />
      </Toolbar>
      {showHistory ? (
        <ShellHistoryView query={query} />
      ) : snippets.length > 0 ? (
        <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto pt-[19px] pr-[27px] pb-8 pl-8">
          <SectionTitle>Snippets</SectionTitle>
          <CardGrid view={view}>
            {snippets.map((snippet) => (
              <div key={snippet.id} className="group flex min-w-0 cursor-default items-center gap-[11px] rounded-[10px] bg-surface pr-2 pl-2 hover:bg-card-hover">
                <span className="flex h-[38px] w-[38px] shrink-0 items-center justify-center rounded-lg bg-accent">
                  <Icon name="braces" size={20} />
                </span>
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate text-sm leading-5 font-semibold">{snippet.label}</span>
                  <span className="truncate font-mono text-xs leading-4 text-fg-card-sub">{snippet.command}</span>
                </span>
                <button
                  aria-label={`Executar ${snippet.label} em hosts`}
                  onClick={() => actions.runSnippet(snippet)}
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-fg-secondary opacity-0 group-hover:opacity-100 hover:bg-input hover:text-fg"
                >
                  <Icon name="rocket" size={16} />
                </button>
                <button
                  aria-label={`Editar ${snippet.label}`}
                  onClick={() => actions.editSnippet(snippet)}
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-fg-secondary opacity-0 group-hover:opacity-100 hover:bg-input hover:text-fg"
                >
                  <Icon name="pencil" size={16} />
                </button>
                <button
                  aria-label={`Excluir ${snippet.label}`}
                  onClick={() => actions.deleteSnippet(snippet)}
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-fg-secondary opacity-0 group-hover:opacity-100 hover:bg-input hover:text-[#f2a0a0]"
                >
                  <Icon name="trash" size={16} />
                </button>
              </div>
            ))}
          </CardGrid>
        </div>
      ) : (
        <EmptyState icon="braces" title="Create snippet" description="Save your most used commands as snippets to reuse them in one click." />
      )}
    </>
  );
}

export function KnownHostsPage() {
  const [view, setView] = useView();
  const [query, setQuery] = useState("");
  const { state } = useAppState();
  const q = query.trim().toLowerCase();
  const knownHosts = state.knownHosts.filter((k) => `${k.hostname} ${k.keyType} ${k.fingerprint}`.toLowerCase().includes(q));

  return (
    <>
      <Toolbar right={<ViewMenu view={view} onView={setView} />}>
        <SecondaryButton label="Import" onClick={actions.importKnownHosts} />
        <SearchInput value={query} onChange={setQuery} placeholder="Filtrar known hosts…" />
      </Toolbar>
      <div className="flex min-h-0 flex-1 flex-col gap-3.5 overflow-y-auto pt-[18px] pr-[27px] pb-8 pl-8">
        <SectionTitle>Known Hosts</SectionTitle>
        {knownHosts.length === 0 ? (
          <p className="pt-4 text-sm text-fg-secondary">
            Nenhuma chave confiável ainda. Conecte em um host e confirme a impressão digital, ou importe um arquivo known_hosts.
          </p>
        ) : (
          <CardGrid view={view}>
            {knownHosts.map((knownHost) => (
              <div key={knownHost.id} className="group flex min-w-0 cursor-default items-center gap-[11px] rounded-[10px] bg-surface pr-2 pl-2 hover:bg-card-hover">
                <span className="flex h-[38px] w-[38px] shrink-0 items-center justify-center rounded-lg bg-accent">
                  <Icon name="fingerprint" size={20} />
                </span>
                <button onClick={() => actions.openKnownHost(knownHost)} className="flex min-w-0 flex-1 flex-col text-left">
                  <span className="truncate text-sm leading-5 font-semibold">{knownHost.hostname}</span>
                  <span className="truncate font-mono text-xs leading-4 text-fg-card-sub">{knownHost.keyType} · {knownHost.fingerprint}</span>
                </button>
                <button
                  aria-label={`Excluir ${knownHost.hostname}`}
                  onClick={() => actions.deleteKnownHost(knownHost)}
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-fg-secondary opacity-0 group-hover:opacity-100 hover:bg-input hover:text-[#f2a0a0]"
                >
                  <Icon name="trash" size={16} />
                </button>
              </div>
            ))}
          </CardGrid>
        )}
      </div>
    </>
  );
}
