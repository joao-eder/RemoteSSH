import { useEffect, useMemo, useRef, useState } from "react";
import type { Group } from "../../../shared/types";
import { actions } from "../actions";
import { GhostButton, IconButton, SplitButton } from "../components/Buttons";
import { Card, CardGrid, EmptyState, SectionTitle, type ViewMode } from "../components/Content";
import { useAppState } from "../data/appStore";
import { collectGroupPaths, groupName, parentGroupPath, resolveGroupPaths } from "../utils/groups";

export function HostsPage() {
  const [query, setQuery] = useState("");
  const [view, setView] = useState<ViewMode>("grid");
  const [group, setGroup] = useState("");
  const [tag, setTag] = useState("");
  const [sort, setSort] = useState<"label" | "address">("label");
  const editTimer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(editTimer.current), []);
  const { state, loading, loadError } = useAppState();
  const { groups, hosts } = state;
  const q = query.trim().toLowerCase();
  const tags = useMemo(() => [...new Set(hosts.flatMap((host) => host.tags))].sort(), [hosts]);
  const allGroupPaths = useMemo(() => collectGroupPaths(groups, hosts.map((host) => host.groupPath)), [groups, hosts]);
  const groupByPath = useMemo(() => {
    const pathsById = resolveGroupPaths(groups);
    const map = new Map<string, Group>();
    groups.forEach((item) => map.set(pathsById.get(item.id) ?? item.name, item));
    return map;
  }, [groups]);
  const matches = (label: string, extra = "") => `${label} ${extra}`.toLowerCase().includes(q);
  const hostCountFor = (path: string) => hosts.filter((host) => host.groupPath === path || host.groupPath?.startsWith(`${path}/`)).length;
  const visibleGroups = useMemo(() => allGroupPaths
    .filter((path) => (q ? matches(path) : parentGroupPath(path) === group))
    .filter((path) => !group || path === group || path.startsWith(`${group}/`))
    .filter((path) => !tag || hosts.some((host) => (host.groupPath === path || host.groupPath?.startsWith(`${path}/`)) && host.tags.includes(tag))), [allGroupPaths, q, group, tag, hosts]);
  const visibleHosts = useMemo(() => hosts
    .filter((host) => matches(host.label, `${host.username} ${host.address} ${host.tags.join(" ")} ${host.groupPath ?? ""}`))
    .filter((host) => !group || host.groupPath === group || host.groupPath?.startsWith(`${group}/`))
    .filter((host) => !tag || host.tags.includes(tag))
    .sort((a, b) => (sort === "label" ? a.label : a.address).localeCompare(sort === "label" ? b.label : b.address)), [hosts, q, group, tag, sort]);
  const currentGroup = groupByPath.get(group);
  const connect = () => q && actions.quickConnect(query.trim());

  if (loading) return <div className="flex flex-1 items-center justify-center text-sm text-fg-secondary">Carregando dados locais…</div>;
  if (loadError) return <div className="flex flex-1 flex-col items-center justify-center gap-3 text-sm text-fg-secondary"><p>{loadError}</p><button onClick={() => void actions.refresh()} className="rounded-lg bg-button px-4 py-2 text-fg">Tentar novamente</button></div>;

  const crumbs = group ? group.split("/") : [];
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="shrink-0 bg-surface px-2 pt-2">
        <form className="flex h-9 items-center rounded-lg bg-input pr-1 pl-3" onSubmit={(event) => { event.preventDefault(); connect(); }}>
          <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Find a host or ssh user@hostname..." aria-label="Find a host or quick connect" className="h-full flex-1 bg-transparent text-sm text-fg outline-none placeholder:text-fg-secondary" />
          <button type="submit" disabled={!q} className="h-7 w-[76px] rounded-md bg-button-muted text-sm font-medium text-fg-muted enabled:bg-accent enabled:text-fg enabled:hover:bg-accent-hover">Connect</button>
        </form>
        <div className="flex h-[57px] items-start pt-5 pr-[3px] pl-1">
          <div className="flex items-center gap-[15px]">
            <SplitButton label="New host" onClick={actions.newHost} menu={[{ id: "host", label: "New host", icon: "server" }, { id: "group", label: "New group", icon: "group" }, { id: "import", label: "Import from CSV…", icon: "file-import" }]} onMenuSelect={(id) => id === "group" ? actions.newGroup() : id === "import" ? actions.importHostsCsv() : actions.newHost()} />
            <GhostButton icon="terminal" label="Terminal" onClick={actions.openLocalTerminal} />
            <GhostButton icon="serial" label="Serial" onClick={actions.openSerial} />
          </div>
          <div className="ml-auto flex items-center gap-1">
            {tags.length > 0 && <select aria-label="Filter by tag" value={tag} onChange={(event) => setTag(event.target.value)} className="h-7 max-w-28 rounded-md bg-button px-2 text-xs outline-none"><option value="">All tags</option>{tags.map((item) => <option key={item}>{item}</option>)}</select>}
            <IconButton icon="grid" label={view === "grid" ? "Ver em lista" : "Ver em grade"} onClick={() => setView(view === "grid" ? "list" : "grid")} />
            <IconButton icon="list" label={sort === "label" ? "Ordenar por endereço" : "Ordenar por nome"} active={sort === "address"} onClick={() => setSort(sort === "label" ? "address" : "label")} />
          </div>
        </div>
      </div>

      <div className="flex min-h-0 flex-1 flex-col gap-[34px] overflow-y-auto pt-[19px] pr-[27px] pb-8 pl-8">
        {group && <div className="flex flex-wrap items-center gap-2 text-sm">
          <button onClick={() => setGroup("")} className="text-fg-secondary hover:text-fg">Hosts</button>
          {crumbs.map((crumb, index) => <span key={crumb + index} className="flex items-center gap-2"><span className="text-fg-muted">/</span><button onClick={() => setGroup(crumbs.slice(0, index + 1).join("/"))} className={index === crumbs.length - 1 ? "" : "text-fg-secondary hover:text-fg"}>{crumb}</button></span>)}
          {currentGroup && <button onClick={() => actions.editGroup(currentGroup)} className="ml-auto text-xs text-fg-secondary hover:text-fg">Edit group</button>}
        </div>}
        {visibleGroups.length > 0 && <section className="flex flex-col gap-4"><SectionTitle>Groups</SectionTitle><CardGrid view={view}>{visibleGroups.map((path) => {
          const count = hostCountFor(path);
          return <Card key={path} icon="group" title={groupName(path)} subtitle={parentGroupPath(path) ? `${path} · ${count} ${count === 1 ? "Host" : "Hosts"}` : `${count} ${count === 1 ? "Host" : "Hosts"}`} onClick={() => setGroup(path)} onDoubleClick={() => setGroup(path)} />;
        })}</CardGrid></section>}
        {visibleHosts.length > 0 && <section className="flex flex-col gap-4"><SectionTitle>{group || "Hosts"}</SectionTitle><CardGrid view={view}>{visibleHosts.map((host) => <Card key={host.id} icon="server" title={host.label} subtitle={`${host.protocol}${host.username ? `, ${host.username}` : ""} · ${host.address}`} onClick={() => { window.clearTimeout(editTimer.current); editTimer.current = window.setTimeout(() => actions.selectHost(host), 240); }} onDoubleClick={() => { window.clearTimeout(editTimer.current); actions.connectHost(host); }} />)}</CardGrid></section>}
        {hosts.length === 0 && !q ? <EmptyState icon="server" title="Add your first host" description="Create a host or import your existing infrastructure from CSV." /> : visibleHosts.length === 0 && visibleGroups.length === 0 ? <p className="text-sm text-fg-secondary">Nenhum host encontrado. Pressione Enter para conectar em “{query.trim()}”.</p> : null}
        {hosts.length === 0 && <div className="-mt-16 flex justify-center pb-20"><button onClick={() => void actions.importHostsCsv()} className="rounded-lg bg-accent px-4 py-2 text-sm font-semibold hover:bg-accent-hover">Import from CSV</button></div>}
      </div>
    </div>
  );
}
