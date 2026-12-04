import { useMemo, useRef, useState } from "react";
import { actions } from "../actions";
import { GhostButton, IconButton, SplitButton, Dropdown, type MenuItem } from "../components/Buttons";
import { Card, CardGrid, SectionTitle, ViewMenu, type ViewMode } from "../components/Content";
import { HostDetails } from "../components/HostDetails";
import { Icon } from "../icons/Icon";
import { Popover, useDismiss } from "../components/Popover";
import { useAppState } from "../data/appStore";
import { hostFilters, hostInGroup, useHostFilters, type HostSort } from "../data/hostFilters";
import type { Group, Host } from "../../../shared/types";

type Panel = { kind: "host"; hostId?: string; isNew?: boolean } | { kind: "group" } | null;

/** Full path of a group ("Região/Sul"), following parent links. */
function groupFullPath(groups: Group[], group: Group): string {
  const byId = new Map(groups.map((g) => [g.id, g]));
  const parts: string[] = [];
  const visited = new Set<string>();
  let current: Group | undefined = group;
  while (current && !visited.has(current.id)) {
    visited.add(current.id);
    parts.unshift(current.name);
    current = current.parentId ? byId.get(current.parentId) : undefined;
  }
  return parts.join("/");
}

const SORTS: { id: HostSort; label: string; icon: string }[] = [
  { id: "label", label: "Nome (A–Z)", icon: "sort" },
  { id: "recent", label: "Modificados recentemente", icon: "clock" },
  { id: "protocol", label: "Protocolo", icon: "server" },
];

/** "New Group" panel: only the name (hosts join a group from their Host Details). */
function NewGroupPanel({ onClose }: { onClose: () => void }) {
  const [name, setName] = useState("");
  const create = () => {
    void actions.createGroup(name.trim());
    onClose();
  };
  return (
    <aside aria-label="New Group" className="flex w-[338px] shrink-0 flex-col border-l border-border bg-surface">
      <header className="flex h-[57px] shrink-0 items-center border-b border-border-toolbar pr-3 pl-4">
        <h2 className="flex-1 text-base font-semibold">New Group</h2>
        <button aria-label="Fechar painel" onClick={onClose} className="flex h-8 w-8 items-center justify-center rounded-md hover:bg-hover">
          <Icon name="panel-close" size={18} />
        </button>
      </header>
      <div className="flex-1 py-4">
        <section className="mx-4 rounded-xl bg-hover px-5 py-4">
          <h3 className="mb-2.5 text-sm font-semibold">General</h3>
          <label className="flex h-[35px] items-center gap-2 rounded-lg border border-border-empty px-2.5 focus-within:border-accent-ring">
            <Icon name="group" size={14} className="text-fg-muted" />
            <input
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && name.trim() && create()}
              placeholder="Name"
              className="h-full flex-1 bg-transparent text-sm outline-none placeholder:text-fg-muted"
            />
          </label>
        </section>
      </div>
      <div className="p-4 pt-3">
        <button disabled={!name.trim()} onClick={create} className="h-9 w-full rounded-lg text-sm font-semibold disabled:bg-button-muted disabled:text-fg-muted enabled:bg-accent enabled:hover:bg-accent-hover">
          Create group
        </button>
      </div>
    </aside>
  );
}

export function HostsPage() {
  const [query, setQuery] = useState("");
  const [view, setView] = useState<ViewMode>("grid");
  const [selected, setSelected] = useState<string | null>(null);
  const [panel, setPanel] = useState<Panel>(null);
  const [tagsOpen, setTagsOpen] = useState(false);
  const [sortOpen, setSortOpen] = useState(false);
  /** host-card right-click menu (design "Overlay _ Host actions") */
  const [ctxMenu, setCtxMenu] = useState<{ host: Host; x: number; y: number } | null>(null);
  const ctxRef = useRef<HTMLDivElement>(null);
  useDismiss(ctxRef, () => setCtxMenu(null));
  const tagsBtn = useRef<HTMLButtonElement>(null);
  const sortBtn = useRef<HTMLButtonElement>(null);
  const { state } = useAppState();
  const filters = useHostFilters();
  const { hosts, groups, credentials } = state;

  const newHost = () => {
    setSelected(null);
    setPanel({ kind: "host", isNew: true });
  };
  const panelHost = panel?.kind === "host" && panel.hostId ? hosts.find((host) => host.id === panel.hostId) : undefined;

  const q = query.trim().toLowerCase();
  const credentialOf = (host: Host) => credentials.find((c) => c.id === host.credentialId);
  const visibleGroups = useMemo(() => {
    const base = groups.filter((g) => !filters.groupPath || groupFullPath(groups, g) === filters.groupPath || groupFullPath(groups, g).startsWith(`${filters.groupPath}/`));
    return base.filter((g) => g.name.toLowerCase().includes(q)).sort((a, b) => a.name.localeCompare(b.name));
  }, [groups, q, filters.groupPath]);
  const visibleHosts = useMemo(() => {
    const matches = (host: Host) => `${host.label} ${host.username} ${host.address} ${host.tags.join(" ")}`.toLowerCase().includes(q);
    const tagged = (host: Host) => !filters.tags.length || filters.tags.every((tag) => host.tags.includes(tag));
    return hosts
      .filter((host) => matches(host) && tagged(host) && hostInGroup(host.groupPath, filters.groupPath))
      .sort((a, b) => {
        if (filters.sort === "recent") return b.updatedAt.localeCompare(a.updatedAt);
        if (filters.sort === "protocol") return a.protocol.localeCompare(b.protocol) || a.label.localeCompare(b.label);
        return a.label.localeCompare(b.label);
      });
  }, [hosts, q, filters]);

  const connect = () => q && actions.quickConnect(query.trim());
  const allTags = useMemo(() => [...new Set(hosts.flatMap((host) => host.tags))].sort(), [hosts]);
  const currentGroup = groups.find((g) => groupFullPath(groups, g) === filters.groupPath);

  return (
    <div className="flex min-h-0 flex-1">
      <div className="flex min-w-0 flex-1 flex-col">
        {/* search + toolbar */}
        <div className="shrink-0 bg-surface px-2 pt-2">
          <form
            className="flex h-9 items-center rounded-lg bg-input pr-1 pl-3"
            onSubmit={(e) => {
              e.preventDefault();
              connect();
            }}
          >
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Find a host or ssh user@hostname..."
              className="h-full flex-1 bg-transparent text-sm text-fg outline-none placeholder:text-fg-secondary"
            />
            <button
              type="submit"
              disabled={!q}
              className="h-7 w-[76px] rounded-md bg-button-muted text-sm font-medium text-fg-muted enabled:bg-accent enabled:text-fg enabled:hover:bg-accent-hover"
            >
              Connect
            </button>
          </form>

          <div className="flex h-[57px] items-start pt-5 pr-[3px] pl-1">
            <div className="flex items-center gap-[15px]">
              <SplitButton
                label="New host"
                onClick={newHost}
                menu={[
                  { id: "group", label: "New Group", icon: "group" },
                  { id: "import", label: "Import from CSV…", icon: "file-import" },
                ]}
                onMenuSelect={(id) => {
                  if (id === "group") setPanel({ kind: "group" });
                  else actions.importHostsCsv();
                }}
              />
              <GhostButton icon="terminal" label="Terminal" onClick={actions.openLocalTerminal} />
              <GhostButton icon="serial" label="Serial" onClick={actions.openSerial} />
            </div>
            <div className="ml-auto flex items-center gap-2">
              <ViewMenu view={view} onView={setView} />
              <div className="relative">
                <IconButton ref={tagsBtn} icon="tag" label="Tags" aria-expanded={tagsOpen} active={filters.tags.length > 0} onClick={() => setTagsOpen((o) => !o)} />
                <Popover open={tagsOpen} onClose={() => setTagsOpen(false)} anchor={tagsBtn} className="top-[calc(100%+8px)] right-0">
                  <div className="flex w-[190px] flex-col gap-0.5 rounded-lg border border-input bg-dropdown p-1.5 shadow-popover">
                    {allTags.length === 0 && <p className="px-3 py-2 text-xs text-fg-secondary">Nenhuma tag cadastrada.</p>}
                    {allTags.map((tag) => (
                      <button
                        key={tag}
                        role="menuitemcheckbox"
                        aria-checked={filters.tags.includes(tag)}
                        onClick={() => hostFilters.toggleTag(tag)}
                        className="flex h-8 items-center gap-2.5 rounded-md px-2.5 text-left text-[13px] font-medium hover:bg-input"
                      >
                        <Icon name="tag" size={14} className="text-fg-secondary" />
                        <span className="flex-1 truncate">{tag}</span>
                        {filters.tags.includes(tag) && <Icon name="check" size={14} className="text-fg-secondary" />}
                      </button>
                    ))}
                  </div>
                </Popover>
              </div>
              <div className="relative">
                <IconButton ref={sortBtn} icon="list" label="Ordenar" aria-expanded={sortOpen} onClick={() => setSortOpen((o) => !o)} />
                <Popover open={sortOpen} onClose={() => setSortOpen(false)} anchor={sortBtn} className="top-[calc(100%+8px)] right-[-60px]">
                  <Dropdown
                    items={SORTS as MenuItem[]}
                    onSelect={(id) => {
                      hostFilters.set({ sort: id as HostSort });
                      setSortOpen(false);
                    }}
                  />
                </Popover>
              </div>
            </div>
          </div>
        </div>

        {/* group filter chip */}
        {currentGroup && (
          <div className="flex items-center gap-2 px-8 pt-3">
            <span className="flex h-7 items-center gap-2 rounded-full bg-accent px-3 text-xs font-semibold text-accent-light">
              <Icon name="group" size={13} />
              {currentGroup.name}
              <button aria-label="Remover filtro de grupo" onClick={() => hostFilters.clearGroup()} className="rounded-full hover:bg-white/10">
                <Icon name="close" size={12} />
              </button>
            </span>
          </div>
        )}

        {/* groups + hosts */}
        <div className="flex min-h-0 flex-1 flex-col gap-[34px] overflow-y-auto pt-[19px] pr-[27px] pb-8 pl-8">
          {visibleGroups.length > 0 && (
            <section className="flex flex-col gap-4">
              <SectionTitle>Groups</SectionTitle>
              <CardGrid view={view}>
                {visibleGroups.map((g) => (
                  <Card key={g.id} view={view} icon="group" title={g.name} subtitle={`${g.hostCount} ${g.hostCount === 1 ? "Host" : "Hosts"}`} onClick={() => hostFilters.set({ groupPath: groupFullPath(groups, g) })} />
                ))}
              </CardGrid>
            </section>
          )}
          {visibleHosts.length > 0 && (
            <section className="flex flex-col gap-4">
              <SectionTitle>Hosts</SectionTitle>
              <CardGrid view={view}>
                {visibleHosts.map((host) => {
                  const credential = credentialOf(host);
                  return (
                    <Card
                      key={host.id}
                      view={view}
                      icon="server"
                      title={host.label || host.address}
                      subtitle={[host.protocol, host.username, credential ? "credencial salva" : ""].filter(Boolean).join(", ")}
                      selected={selected === host.id}
                      onClick={() => {
                        setSelected(host.id);
                        if (panel?.kind === "host") setPanel({ kind: "host", hostId: host.id });
                      }}
                      onDoubleClick={() => actions.connectHost(host)}
                      onContextMenu={(e) => {
                        e.preventDefault();
                        setSelected(host.id);
                        setCtxMenu({ host, x: e.clientX, y: e.clientY });
                      }}
                      onEdit={() => {
                        setSelected(host.id);
                        setPanel({ kind: "host", hostId: host.id });
                      }}
                    />
                  );
                })}
              </CardGrid>
            </section>
          )}
          {visibleGroups.length + visibleHosts.length === 0 && (
            <p className="text-sm text-fg-secondary">
              {hosts.length === 0 && !q
                ? "Nenhum host no arquivo. Use New host ▾ → Import from CSV… para importar ou crie um novo host."
                : <>Nenhum host encontrado. Pressione Enter ou clique em Connect para conectar em “{query.trim()}”.</>}
            </p>
          )}
        </div>
      </div>
      {panel?.kind === "host" && (
        <HostDetails
          key={panel.isNew ? "new" : panel.hostId}
          host={panelHost}
          isNew={panel.isNew}
          /* no panel switch on creation: HostDetails tracks the new id internally,
             so fields (and a typed password) survive the first auto-save */
          onCreated={() => undefined}
          onClose={() => setPanel(null)}
        />
      )}
      {panel?.kind === "group" && <NewGroupPanel onClose={() => setPanel(null)} />}
      {/* host-card right-click menu (design "Overlay _ Host actions"): Connect / Add Telnet / Duplicate / Remove */}
      {ctxMenu && (
        <div
          ref={ctxRef}
          role="menu"
          aria-label="Host actions"
          className="fixed z-50 w-[168px] rounded-lg border border-input bg-dropdown p-1.5 shadow-popover"
          style={{
            left: Math.max(4, Math.min(ctxMenu.x, window.innerWidth - 184)),
            top: Math.max(4, Math.min(ctxMenu.y, window.innerHeight - 180)),
          }}
        >
          <Dropdown
            items={[
              { id: "connect", label: "Connect", icon: "rocket" },
              ctxMenu.host.telnetPort
                ? { id: "remove-telnet", label: "Remove Telnet", icon: "close" as const }
                : { id: "add-telnet", label: "Add Telnet", icon: "plus-circle" as const },
              { id: "duplicate", label: "Duplicate", icon: "copy" },
              { id: "remove", label: "Remove", icon: "trash" },
            ]}
            onSelect={(id) => {
              const host = ctxMenu.host;
              setCtxMenu(null);
              if (id === "connect") actions.connectHost(host);
              else if (id === "add-telnet") void actions.setTelnetPort(host, 23);
              else if (id === "remove-telnet") void actions.setTelnetPort(host, undefined);
              else if (id === "duplicate") actions.duplicateHost(host);
              else if (id === "remove") actions.deleteHost(host);
            }}
          />
        </div>
      )}
    </div>
  );
}
