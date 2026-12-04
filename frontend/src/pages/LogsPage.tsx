import { useMemo, useState } from "react";
import { actions } from "../actions";
import { Icon } from "../icons/Icon";
import { useAppState } from "../data/appStore";

const COLS = "grid grid-cols-[150px_minmax(180px,1fr)_minmax(180px,1fr)_30px]";
export function LogsPage() {
  const { state } = useAppState(); const [sort, setSort] = useState<"date" | "saved">("date"); const [query, setQuery] = useState("");
  const sorted = useMemo(() => state.logs.filter((log) => `${log.hostLabel} ${log.hostDetails} ${log.content}`.toLowerCase().includes(query.toLowerCase())).sort((a, b) => sort === "saved" ? Number(b.saved) - Number(a.saved) || b.startedAt.localeCompare(a.startedAt) : b.startedAt.localeCompare(a.startedAt)), [state.logs, sort, query]);
  const timeRange = (startedAt: string, endedAt?: string) => `${new Date(startedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })} - ${endedAt ? new Date(endedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "active"}`;
  return <div className="flex min-h-0 flex-1 flex-col">
    <div className="flex h-[51px] shrink-0 items-center gap-3 border-b border-surface px-5"><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search session logs…" className="h-8 w-72 rounded-lg bg-input px-3 text-xs outline-none" /><button onClick={actions.clearLogs} className="ml-auto text-xs text-fg-secondary hover:text-fg">Clear unsaved</button></div>
    <div className={`${COLS} h-[42px] shrink-0 items-center border-b border-surface px-6 text-sm font-semibold`}><button className="flex items-center gap-2" onClick={() => setSort("date")}>Date <Icon name="sort" size={15} className={sort === "date" ? "text-fg" : "text-fg-secondary"} /></button><span>User</span><span>Host</span><button className="flex items-center gap-2" onClick={() => setSort("saved")} title="Saved first"><Icon name="bookmark" size={15} className={sort === "saved" ? "text-fg" : "text-fg-secondary"} /></button></div>
    <div className="mt-[13px] mr-3 ml-[11px] min-h-0 flex-1 overflow-y-auto rounded-t-xl">{sorted.map((log) => <div key={log.id} role="button" tabIndex={0} onClick={() => actions.openLog(log)} onKeyDown={(event) => event.key === "Enter" && actions.openLog(log)} className={`${COLS} h-[60px] items-center border-b border-content bg-surface px-6 hover:bg-card-hover`}>
      <div className="flex flex-col"><span className="text-sm font-semibold">{new Date(log.startedAt).toLocaleDateString()}</span><span className="text-[11px] text-fg-secondary">{timeRange(log.startedAt, log.endedAt)}</span></div>
      <div className="flex min-w-0 items-center gap-2.5"><span className="flex h-[30px] w-[30px] items-center justify-center rounded-full bg-titlebar"><Icon name="person" size={19} className="text-fg-secondary" /></span><div className="min-w-0"><span className="block truncate text-sm font-semibold">Local user</span><span className="block truncate text-[11px] text-fg-secondary">This computer</span></div></div>
      <div className="flex min-w-0 items-center gap-3"><span className="flex h-[24px] w-[24px] items-center justify-center rounded-[5px] bg-accent"><Icon name="server" size={15} /></span><div className="min-w-0"><span className="block truncate text-sm font-semibold">{log.hostLabel}</span><span className="block truncate text-[11px] text-fg-secondary">{log.hostDetails}</span></div></div>
      <button aria-label={log.saved ? "Remove bookmark" : "Save log"} onClick={(event) => { event.stopPropagation(); void actions.toggleLogSaved(log); }} className="flex h-7 w-7 items-center justify-center rounded-[5px] bg-input hover:bg-button"><Icon name={log.saved ? "bookmark-filled" : "bookmark"} size={14} className={log.saved ? "text-accent-light" : ""} /></button>
    </div>)}{!sorted.length && <div className="flex h-64 flex-col items-center justify-center text-sm text-fg-secondary"><Icon name="clock" size={30} /><p className="mt-4">{state.logs.length ? "Nenhum log encontrado." : "Os logs das sessões aparecerão aqui."}</p></div>}</div>
  </div>;
}
