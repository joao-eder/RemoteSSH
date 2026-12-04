import { useMemo, useState, type ReactNode } from "react";
import type { Forwarding } from "../../../shared/types";
import { actions } from "../actions";
import { GhostButton, IconButton, SecondaryButton, SplitButton } from "../components/Buttons";
import { Card, CardGrid, EmptyState, SectionTitle, Toolbar, type ViewMode } from "../components/Content";
import { toast } from "../components/Toast";
import { useAppState } from "../data/appStore";
import { setForwardingActive, useForwardingState } from "../data/forwardingStore";

function SearchInput({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  return <input value={value} onChange={(event) => onChange(event.target.value)} placeholder="Search…" aria-label="Search" className="h-7 w-40 rounded-md bg-input px-2.5 text-xs outline-none placeholder:text-fg-secondary" />;
}
function Collection({ children, empty, view }: { children: ReactNode; empty: boolean; view: ViewMode }) {
  return <div className="flex min-h-0 flex-1 flex-col gap-3.5 overflow-y-auto pt-[18px] pr-[27px] pb-8 pl-8">{empty ? null : <><SectionTitle>Items</SectionTitle><CardGrid view={view}>{children}</CardGrid></>}</div>;
}

export function KeychainPage() {
  const [view, setView] = useState<ViewMode>("grid"); const [query, setQuery] = useState(""); const { state } = useAppState();
  const items = useMemo(() => state.credentials.filter((item) => `${item.label} ${item.username ?? ""} ${item.fingerprint ?? ""}`.toLowerCase().includes(query.toLowerCase())), [state.credentials, query]);
  return <><Toolbar right={<><SearchInput value={query} onChange={setQuery} /><IconButton icon="grid" label="Grade" active={view === "grid"} onClick={() => setView("grid")} /><IconButton icon="list" label="Lista" active={view === "list"} onClick={() => setView("list")} /></>}><SplitButton label="New key" onClick={actions.newKey} menu={[{ id: "import", label: "Import key", icon: "key" }, { id: "generate", label: "Generate key", icon: "key" }]} onMenuSelect={(id) => id === "generate" ? actions.generateKey() : actions.importKey()} /><GhostButton icon="certificate" label="Certificate" onClick={actions.newCertificate} /><GhostButton icon="hello" label="System keyring" onClick={actions.windowsHello} /><GhostButton icon="fido" label="FIDO2" onClick={actions.fido2} /></Toolbar>
    {state.credentials.length === 0 ? <EmptyState icon="key" title="Add credentials" description="Store your credentials to quickly and securely access your servers." /> : <Collection view={view} empty={!items.length}>{items.map((credential) => <Card key={credential.id} icon={credential.type === "key" ? "key" : "person"} title={credential.label} subtitle={`${credential.type}${credential.username ? ` · ${credential.username}` : ""}${credential.fingerprint ? ` · ${credential.fingerprint}` : ""}`} onClick={() => actions.editCredential?.(credential)} onDoubleClick={() => actions.editCredential?.(credential)} />)}</Collection>}
    {state.credentials.length > 0 && !items.length && <p className="absolute bottom-8 left-1/2 text-sm text-fg-secondary">Nenhuma credencial encontrada.</p>}
  </>;
}

export function PortForwardingPage() {
  const [view, setView] = useState<ViewMode>("grid"); const [query, setQuery] = useState(""); const [pending, setPending] = useState<string[]>([]); const { state } = useAppState();
  const { activeIds } = useForwardingState();
  const items = state.forwardings.filter((item) => `${item.label} ${item.type}`.toLowerCase().includes(query.toLowerCase()));
  const toggle = async (forwarding: Forwarding) => {
    const running = activeIds.has(forwarding.id); setPending((ids) => [...ids, forwarding.id]);
    try { await setForwardingActive(forwarding.id, !running); toast(running ? "Encaminhamento parado." : "Encaminhamento iniciado."); } catch (error) { toast(error instanceof Error ? error.message : String(error), true); } finally { setPending((ids) => ids.filter((id) => id !== forwarding.id)); }
  };
  return <><Toolbar right={<><SearchInput value={query} onChange={setQuery} /><IconButton icon="grid" label="Grade" active={view === "grid"} onClick={() => setView("grid")} /><IconButton icon="list" label="Lista" active={view === "list"} onClick={() => setView("list")} /></>}><SplitButton label="New forwarding" onClick={() => actions.newForwarding()} menu={[{ id: "local", label: "Local forwarding", icon: "forward" }, { id: "remote", label: "Remote forwarding", icon: "forward" }, { id: "dynamic", label: "Dynamic forwarding", icon: "forward" }]} onMenuSelect={(id) => actions.newForwarding(id as Forwarding["type"])} /></Toolbar>
    {state.forwardings.length === 0 ? <EmptyState icon="forward" title="Set up port forwarding" description="Save port forwarding to access databases, web apps, and other services." /> : <Collection view={view} empty={!items.length}>{items.map((forwarding) => <div key={forwarding.id} className="relative"><Card icon="forward" title={forwarding.label} subtitle={`${forwarding.type} · ${forwarding.bindAddress}:${forwarding.bindPort}${forwarding.type !== "dynamic" ? ` → ${forwarding.targetAddress}:${forwarding.targetPort}` : " · SOCKS5"}`} onClick={() => actions.editForwarding(forwarding)} /><button disabled={pending.includes(forwarding.id)} onClick={(event) => { event.stopPropagation(); void toggle(forwarding); }} className={`absolute top-1/2 right-3 h-6 -translate-y-1/2 rounded-md px-2 text-[10px] font-semibold ${activeIds.has(forwarding.id) ? "bg-accent text-fg" : "bg-input text-fg-secondary"}`}>{pending.includes(forwarding.id) ? "…" : activeIds.has(forwarding.id) ? "STOP" : "START"}</button></div>)}</Collection>}
  </>;
}

export function SnippetsPage() {
  const [view, setView] = useState<ViewMode>("grid"); const [query, setQuery] = useState(""); const { state } = useAppState();
  const items = state.snippets.filter((item) => `${item.label} ${item.description} ${item.command} ${item.tags.join(" ")}`.toLowerCase().includes(query.toLowerCase()));
  return <><Toolbar right={<><SearchInput value={query} onChange={setQuery} /><IconButton icon="grid" label="Grade" active={view === "grid"} onClick={() => setView("grid")} /><IconButton icon="list" label="Lista" active={view === "list"} onClick={() => setView("list")} /></>}><SplitButton label="New snippet" onClick={actions.newSnippet} menu={[{ id: "snippet", label: "New snippet", icon: "braces" }, { id: "package", label: "New snippet package", icon: "braces" }]} onMenuSelect={(id) => id === "package" ? actions.newSnippetPackage() : actions.newSnippet()} /><GhostButton icon="clock" label="Shell History" onClick={actions.shellHistory} /></Toolbar>
    {state.snippets.length === 0 ? <EmptyState icon="braces" title="Create snippet" description="Save your most used commands as snippets to reuse them in one click." /> : <Collection view={view} empty={!items.length}>{items.map((snippet) => <div key={snippet.id} className="relative"><Card icon="braces" title={snippet.label} subtitle={snippet.description || snippet.command} onClick={() => actions.editSnippet(snippet)} /><button title="Run snippet" onClick={(event) => { event.stopPropagation(); actions.runSnippet(snippet); }} className="absolute top-1/2 right-3 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-md bg-accent text-xs hover:bg-accent-hover">▶</button></div>)}</Collection>}
  </>;
}

export function KnownHostsPage() {
  const [view, setView] = useState<ViewMode>("grid"); const [query, setQuery] = useState(""); const { state } = useAppState();
  const items = state.knownHosts.filter((item) => `${item.hostname} ${item.fingerprint} ${item.keyType}`.toLowerCase().includes(query.toLowerCase()));
  return <><Toolbar right={<><SearchInput value={query} onChange={setQuery} /><IconButton icon="grid" label="Grade" active={view === "grid"} onClick={() => setView("grid")} /><IconButton icon="list" label="Lista" active={view === "list"} onClick={() => setView("list")} /></>}><SecondaryButton label="Import" onClick={actions.importKnownHosts} /></Toolbar>
    {state.knownHosts.length === 0 ? <EmptyState icon="fingerprint" title="No known hosts" description="Trusted SSH host keys will appear here after your first connection." /> : <Collection view={view} empty={!items.length}>{items.map((knownHost) => <Card key={knownHost.id} icon="fingerprint" title={`${knownHost.hostname}:${knownHost.port}`} subtitle={`${knownHost.keyType} · ${knownHost.fingerprint}`} onClick={() => actions.openKnownHost(knownHost)} />)}</Collection>}
  </>;
}
