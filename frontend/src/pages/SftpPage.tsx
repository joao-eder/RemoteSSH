import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import type { SftpEntry } from "../../../shared/types";
import { actions } from "../actions";
import { GhostButton, IconButton, SecondaryButton } from "../components/Buttons";
import { EmptyState } from "../components/Content";
import { Field, FormButtons, inputClass, Modal } from "../components/Modal";
import { Icon } from "../icons/Icon";
import { useTerminalState } from "../data/terminalStore";
import { invoke } from "../platform";
import { toast } from "../components/Toast";

const join = (path: string, name: string) => `${path === "/" ? "" : path.replace(/\/$/, "")}/${name}`;
const parent = (path: string) => path === "/" ? "/" : path.replace(/\/[^/]+\/?$/, "") || "/";
const size = (bytes: number) => bytes < 1024 ? `${bytes} B` : bytes < 1024 ** 2 ? `${(bytes / 1024).toFixed(1)} KB` : bytes < 1024 ** 3 ? `${(bytes / 1024 ** 2).toFixed(1)} MB` : `${(bytes / 1024 ** 3).toFixed(1)} GB`;
const errorMessage = (reason: unknown) => reason instanceof Error ? reason.message : String(reason);

type NameDialogProps = {
  title: string;
  initialValue?: string;
  onCancel: () => void;
  onSubmit: (name: string) => Promise<boolean>;
};

function NameDialog({ title, initialValue = "", onCancel, onSubmit }: NameDialogProps) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const name = String(new FormData(event.currentTarget).get("name") ?? "").trim();
    if (!name || name === "." || name === ".." || name.includes("/") || name.includes("\0")) {
      setError("Informe um nome válido, sem barras.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      if (await onSubmit(name)) onCancel();
    } finally {
      setBusy(false);
    }
  };
  return <Modal title={title} onClose={onCancel}><form onSubmit={submit} className="flex flex-col gap-4">
    <Field label="Name"><input name="name" defaultValue={initialValue} className={inputClass} autoFocus required maxLength={255} /></Field>
    {error && <p role="alert" className="text-xs text-[#e4a6a6]">{error}</p>}
    <FormButtons onCancel={onCancel} busy={busy} submitLabel="Confirm" />
  </form></Modal>;
}

export function SftpPage() {
  const { sftp } = useTerminalState();
  const sessionId = sftp?.sessionId;
  const [path, setPath] = useState(sftp?.initialPath || "/");
  const [entries, setEntries] = useState<SftpEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [operating, setOperating] = useState(false);
  const [error, setError] = useState("");
  const [selected, setSelected] = useState<SftpEntry | null>(null);
  const [nameDialog, setNameDialog] = useState<{ mode: "mkdir" | "rename"; entry?: SftpEntry } | null>(null);
  const requestId = useRef(0);

  const list = useCallback(async (target: string) => {
    if (!sessionId) return;
    const currentRequest = ++requestId.current;
    setLoading(true);
    setError("");
    try {
      const result = await invoke<{ path?: string; entries: SftpEntry[] } | SftpEntry[]>("sftp:list", { sessionId, path: target });
      if (currentRequest !== requestId.current) return;
      const nextEntries = Array.isArray(result) ? result : result.entries;
      setEntries([...nextEntries].sort((a, b) => Number(b.type === "directory") - Number(a.type === "directory") || a.name.localeCompare(b.name)));
      setPath(Array.isArray(result) ? target : result.path || target);
      setSelected(null);
    } catch (reason) {
      if (currentRequest === requestId.current) setError(errorMessage(reason));
    } finally {
      if (currentRequest === requestId.current) setLoading(false);
    }
  }, [sessionId]);

  useEffect(() => {
    if (sftp) void list(sftp.initialPath || "/");
    return () => { requestId.current += 1; };
  }, [sessionId, list]);

  if (!sftp) return <EmptyState icon="folder" title="Open an SFTP session" description="Select an SSH host to manage its files." />;

  const operation = async (callback: () => Promise<unknown>, success: string, refresh = true) => {
    setOperating(true);
    try {
      const result = await callback();
      if (result && typeof result === "object" && "canceled" in result && result.canceled) return false;
      if (refresh) await list(path);
      toast(success);
      return true;
    } catch (reason) {
      toast(errorMessage(reason), true);
      return false;
    } finally {
      setOperating(false);
    }
  };
  const download = (entry: SftpEntry, entryPath: string) => void operation(
    () => invoke("sftp:download", { sessionId: sftp.sessionId, remotePath: entryPath, name: entry.name }),
    "Download concluído.",
    false,
  );

  return <div className="flex min-h-0 flex-1 flex-col">
    <div className="flex h-[57px] shrink-0 items-center gap-2 border-b border-border bg-surface px-3">
      <button onClick={actions.backToLibrary} className="mr-2 flex items-center gap-2 text-xs text-fg-secondary hover:text-fg"><Icon name="chevron-right" size={14} className="rotate-180" />Hosts</button>
      <Icon name="folder" size={17} /><strong className="max-w-48 truncate text-sm">{sftp.title}</strong><span className="rounded bg-accent px-2 py-1 text-[10px]">SFTP SESSION</span>
      <div className="ml-auto flex gap-2"><GhostButton icon="file-import" label="Upload" onClick={() => void operation(() => invoke("sftp:upload", { sessionId: sftp.sessionId, remotePath: path }), "Upload concluído.")} /><SecondaryButton label="New folder" onClick={() => setNameDialog({ mode: "mkdir" })} /><IconButton icon="win-close" label="Close SFTP" onClick={() => void actions.closeSftp(sftp.sessionId)} /></div>
    </div>
    <div className="flex h-11 shrink-0 items-center gap-2 border-b border-border px-4"><IconButton icon="chevron-right" label="Parent directory" className="rotate-[-90deg]" onClick={() => void list(parent(path))} /><input aria-label="Remote path" value={path} onChange={(event) => setPath(event.target.value)} onKeyDown={(event) => event.key === "Enter" && void list(path)} className="h-8 flex-1 rounded-md bg-input px-3 font-mono text-xs outline-none" /><SecondaryButton label="Go" onClick={() => void list(path)} /></div>
    <div className="grid grid-cols-[minmax(240px,1fr)_110px_160px_100px] border-b border-border px-5 py-2 text-xs font-semibold text-fg-secondary"><span>Name</span><span>Size</span><span>Modified</span><span>Actions</span></div>
    <div className="min-h-0 flex-1 overflow-y-auto">
      {entries.map((entry) => {
        const entryPath = entry.path || join(path, entry.name);
        const isSelected = selected?.name === entry.name;
        return <div key={entryPath} onClick={() => setSelected(entry)} onDoubleClick={() => entry.type === "directory" ? void list(entryPath) : undefined} className={`grid h-11 cursor-default grid-cols-[minmax(240px,1fr)_110px_160px_100px] items-center border-b border-border px-5 text-xs hover:bg-surface ${isSelected ? "bg-input" : ""}`}>
          <span className="flex min-w-0 items-center gap-2"><Icon name={entry.type === "directory" ? "folder" : "file"} size={16} /><span className="truncate select-text">{entry.name}</span></span>
          <span className="text-fg-secondary">{entry.type === "directory" ? "—" : size(entry.size)}</span>
          <span className="text-fg-secondary">{entry.modifiedAt ? new Date(entry.modifiedAt * (entry.modifiedAt < 10_000_000_000 ? 1000 : 1)).toLocaleString() : "—"}</span>
          <span className="flex gap-1">{entry.type === "file" && <button disabled={operating} onClick={(event) => { event.stopPropagation(); download(entry, entryPath); }} className="rounded bg-button px-2 py-1 hover:bg-input disabled:opacity-50">Get</button>}{isSelected && <><button disabled={operating} onClick={(event) => { event.stopPropagation(); setNameDialog({ mode: "rename", entry }); }} className="rounded bg-button px-2 py-1 disabled:opacity-50">Ren</button><button disabled={operating} onClick={(event) => { event.stopPropagation(); if (window.confirm(`Excluir “${entry.name}” no servidor remoto?`)) void operation(() => invoke("sftp:delete", { sessionId: sftp.sessionId, path: entryPath, type: entry.type }), "Item excluído."); }} className="rounded bg-[#4b2929] px-2 py-1 disabled:opacity-50">Del</button></>}</span>
        </div>;
      })}
      {loading && <p className="p-8 text-center text-sm text-fg-secondary">Carregando…</p>}
      {error && <div className="p-8 text-center text-sm text-[#e4a6a6]"><p>{error}</p><button onClick={() => void list(path)} className="mt-3 rounded bg-button px-3 py-2 text-fg">Retry</button></div>}
      {!loading && !error && !entries.length && <p className="p-8 text-center text-sm text-fg-secondary">Pasta vazia.</p>}
    </div>
    {nameDialog && <NameDialog
      title={nameDialog.mode === "mkdir" ? "New remote folder" : `Rename ${nameDialog.entry?.name ?? "item"}`}
      initialValue={nameDialog.entry?.name}
      onCancel={() => setNameDialog(null)}
      onSubmit={(name) => nameDialog.mode === "mkdir"
        ? operation(() => invoke("sftp:mkdir", { sessionId: sftp.sessionId, path: join(path, name) }), "Pasta criada.")
        : operation(() => invoke("sftp:rename", { sessionId: sftp.sessionId, oldPath: nameDialog.entry?.path || join(path, nameDialog.entry?.name ?? ""), newPath: join(path, name) }), "Item renomeado.")}
    />}
  </div>;
}
