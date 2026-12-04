import { useMemo, useState } from "react";
import { actions } from "../actions";
import { Icon } from "../icons/Icon";
import { useAppState } from "../data/appStore";
import type { SessionLog } from "../../../shared/types";

// column x positions from the reference: date 24, user 154, host 454, saved 634 (inside the list)
const COLS = "grid grid-cols-[130px_300px_180px_24px]";

function splitDetails(details: string): { user: string; origin: string; protocol: string } {
  const [userPart, rest = ""] = details.split("@", 2);
  const [origin = "", protocol = ""] = rest.split("/");
  return { user: rest.includes("@") || details.includes("@") ? userPart : "", origin, protocol };
}

const dateTime = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "short", year: "numeric" });
const timeOnly = new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", minute: "2-digit" });

function dateLabel(log: SessionLog): string {
  const date = new Date(log.startedAt);
  return Number.isNaN(date.getTime()) ? log.startedAt : dateTime.format(date);
}
function timeRange(log: SessionLog): string {
  const start = new Date(log.startedAt);
  if (Number.isNaN(start.getTime())) return "";
  const end = log.endedAt ? new Date(log.endedAt) : undefined;
  return end && !Number.isNaN(end.getTime()) ? `${timeOnly.format(start)} – ${timeOnly.format(end)}` : timeOnly.format(start);
}

export function LogsPage() {
  const { state } = useAppState();
  const [sort, setSort] = useState<"date" | "saved">("date");

  const sorted = useMemo(() => {
    const byDate = [...state.logs].sort((a, b) => b.startedAt.localeCompare(a.startedAt));
    return sort === "saved" ? byDate.sort((a, b) => Number(b.saved) - Number(a.saved)) : byDate;
  }, [state.logs, sort]);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className={`${COLS} h-[51px] shrink-0 items-center border-b border-surface pl-[35px] text-sm font-semibold`}>
        <button className="flex items-center gap-2" onClick={() => setSort("date")} title="Ordenar por data">
          Date <Icon name="sort" size={15} className={sort === "date" ? "text-fg" : "text-fg-secondary"} />
        </button>
        <span>User</span>
        <span>Host</span>
        <button className="flex items-center gap-2 whitespace-nowrap" onClick={() => setSort("saved")} title="Salvos primeiro">
          Saved <Icon name="bookmark" size={15} className={sort === "saved" ? "text-fg" : "text-fg-secondary"} />
        </button>
      </div>

      <div className="mt-[13px] mr-3 ml-[11px] min-h-0 flex-1 overflow-y-auto rounded-t-xl">
        {sorted.map((log) => {
          const details = splitDetails(log.hostDetails);
          return (
            <div
              key={log.id}
              role="button"
              tabIndex={0}
              onClick={() => actions.openLog(log)}
              onKeyDown={(e) => e.key === "Enter" && actions.openLog(log)}
              className={`${COLS} h-[60px] border-b border-content bg-surface pt-2.5 pl-6 hover:bg-card-hover`}
            >
              <div className="flex flex-col">
                <span className="text-sm leading-5 font-semibold">{dateLabel(log)}</span>
                <span className="text-[11px] leading-4 text-fg-secondary">{timeRange(log)}</span>
              </div>
              <div className="flex items-center gap-2.5 self-start">
                <span className="flex h-[30px] w-[30px] shrink-0 items-end justify-center overflow-hidden rounded-full bg-titlebar">
                  <Icon name="person" size={26} className="text-fg-secondary" />
                </span>
                <div className="flex min-w-0 flex-col">
                  <span className="truncate text-sm leading-5 font-semibold">{details.user || "—"}</span>
                  <span className="truncate text-[11px] leading-4 text-fg-secondary">{details.origin || log.hostDetails}</span>
                </div>
              </div>
              <div className="flex min-w-0 items-start gap-3">
                <span className={`flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-[5px] ${details.protocol === "ssh" ? "bg-accent" : "bg-input"}`} title={details.protocol}>
                  <Icon name="server" size={15} />
                </span>
                <div className="flex min-w-0 flex-col">
                  <span className="max-w-[124px] truncate text-sm leading-5 font-semibold">{log.hostLabel}</span>
                  <span className="truncate text-[11px] leading-4 text-fg-secondary">{log.hostDetails}</span>
                </div>
              </div>
              <button
                aria-label={log.saved ? "Remover dos salvos" : "Salvar log"}
                aria-pressed={log.saved}
                onClick={(e) => {
                  e.stopPropagation();
                  void actions.toggleLogSaved(log);
                }}
                className="flex h-6 w-6 items-center justify-center rounded-[5px] bg-input hover:bg-button"
              >
                <Icon name={log.saved ? "bookmark-filled" : "bookmark"} size={14} className={log.saved ? "text-accent-light" : ""} />
              </button>
            </div>
          );
        })}
        {!sorted.length && (
          <p className="pt-16 text-center text-sm text-fg-secondary">
            Nenhum log ainda. As sessões abertas são registradas aqui quando “Registrar sessões” está ativo nas configurações.
          </p>
        )}
      </div>
    </div>
  );
}
