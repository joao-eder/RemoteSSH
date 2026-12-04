import { useEffect, useState } from "react";
import type { HostKeyEvent } from "../../../shared/types";
import { onEvent, invoke } from "../platform";
import { Modal } from "./Modal";
import { toast } from "./Toast";

export function HostKeyPrompt() {
  const [queue, setQueue] = useState<HostKeyEvent[]>([]);
  const [busy, setBusy] = useState(false);
  useEffect(() => onEvent("hostKey:verify", (value) => setQueue((items) => items.some((item) => item.requestId === value.requestId) ? items : [...items, value])), []);
  const request = queue[0];
  useEffect(() => setBusy(false), [request?.requestId]);
  if (!request) return null;

  const decide = async (trust: boolean) => {
    setBusy(true);
    try {
      await invoke("hostKey:decision", { requestId: request.requestId, trust });
      setQueue((items) => items.filter((item) => item.requestId !== request.requestId));
    } catch (error) {
      toast(error instanceof Error ? error.message : String(error), true);
      setQueue((items) => items.filter((item) => item.requestId !== request.requestId));
    } finally {
      setBusy(false);
    }
  };

  return <Modal title={request.changed ? "A chave do host mudou" : "Novo host SSH"} onClose={() => void decide(false)} description={request.changed ? "Não conecte se essa mudança não era esperada." : "Confira o fingerprint antes de confiar neste servidor."}>
    <div className="flex flex-col gap-4">
      {queue.length > 1 && <p className="text-xs text-fg-secondary">Solicitação 1 de {queue.length}; as demais serão revisadas em sequência.</p>}
      {request.changed && <p className="rounded-lg border border-[#744343] bg-[#351f1f] p-3 text-sm leading-6 text-[#f2c4c4]">A chave apresentada é diferente da salva. Isso pode indicar uma reinstalação legítima ou uma interceptação da conexão.</p>}
      <dl className="grid grid-cols-[110px_1fr] gap-x-3 gap-y-2 text-sm"><dt className="text-fg-secondary">Host</dt><dd>{request.hostname}:{request.port}</dd><dt className="text-fg-secondary">Key type</dt><dd>{request.keyType}</dd><dt className="text-fg-secondary">Fingerprint</dt><dd className="break-all font-mono text-xs leading-5 select-text">{request.fingerprint}</dd></dl>
      <div className="flex justify-end gap-2 border-t border-border pt-4"><button disabled={busy} onClick={() => void decide(false)} className="h-9 rounded-lg px-4 text-sm text-fg-secondary hover:bg-input">Cancel</button><button disabled={busy} onClick={() => void decide(true)} className="h-9 rounded-lg bg-accent px-4 text-sm font-semibold hover:bg-accent-hover disabled:opacity-50">{request.changed ? "Trust new key & reconnect" : "Trust & reconnect"}</button></div>
    </div>
  </Modal>;
}
