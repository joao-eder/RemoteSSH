import { useEffect, useRef, useState, type InputHTMLAttributes, type ReactNode } from "react";
import { actions } from "../actions";
import { Icon, type IconName } from "../icons/Icon";
import { getAppState, mutate, useAppState } from "../data/appStore";
import { Dropdown } from "./Buttons";
import { Popover } from "./Popover";
import type { Credential, Host, Protocol } from "../../../shared/types";

/** Rounded block of the panel ("Address", "General", "SSH on 22 port"…). */
function Block({ title, children, className = "" }: { title?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`mx-4 rounded-xl bg-hover px-5 py-4 ${className}`}>
      {title && <h3 className="mb-2.5 text-sm font-semibold">{title}</h3>}
      {children}
    </section>
  );
}

type InputProps = InputHTMLAttributes<HTMLInputElement> & { icon?: IconName; right?: ReactNode };

/** Outlined input with an optional icon on the left and content on the right. */
function Input({ icon, right, className = "", ...rest }: InputProps) {
  return (
    <label className={`flex h-[35px] items-center gap-2 rounded-lg border border-border-empty px-2.5 focus-within:border-accent-ring ${className}`}>
      {icon && <Icon name={icon} size={14} className="shrink-0 text-fg-muted" />}
      <input {...rest} className="h-full min-w-0 flex-1 bg-transparent text-sm text-fg outline-none placeholder:text-fg-muted" />
      {right}
    </label>
  );
}

function SelectLine({ icon, label, value, onChange, children }: { icon: IconName; label: string; value: string; onChange: (v: string) => void; children: ReactNode }) {
  return (
    <label className="flex h-[35px] items-center gap-2 rounded-lg border border-border-empty px-2.5 focus-within:border-accent-ring">
      <Icon name={icon} size={14} className="text-fg-muted" />
      <span className="flex-1 truncate text-sm text-fg-muted">{label}</span>
      <select
        aria-label={label}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="max-w-[55%] bg-transparent text-right text-sm text-fg-secondary outline-none [&>option]:bg-surface [&>option]:text-fg"
      >
        {children}
      </select>
    </label>
  );
}

const BACKSPACE: { id: NonNullable<Host["backspace"]>; label: string }[] = [
  { id: "default", label: "Default" },
  { id: "ctrl-h", label: "Ctrl+H" },
  { id: "delete", label: "Delete (^?)" },
];

type Draft = {
  label: string;
  address: string;
  port: string;
  telnetPort: string;
  protocol: Protocol;
  username: string;
  groupPath: string;
  tags: string;
  backspace: NonNullable<Host["backspace"]>;
  agentForwarding: boolean;
  legacyAlgorithms: boolean;
  startupSnippetId: string;
  jumpHostId: string;
  credentialId: string;
};

function toDraft(host?: Host): Draft {
  return {
    label: host?.label ?? "",
    address: host?.address ?? "",
    port: String(host?.port ?? (host?.protocol === "telnet" ? 23 : 22)),
    telnetPort: host?.telnetPort ? String(host.telnetPort) : "",
    protocol: host?.protocol ?? "ssh",
    username: host?.username ?? "",
    groupPath: host?.groupPath ?? "",
    tags: (host?.tags ?? []).join(", "),
    backspace: host?.backspace ?? "default",
    agentForwarding: host?.agentForwarding ?? false,
    // legacy algorithms are the app default; the checkbox only records an explicit opt-out
    legacyAlgorithms: host?.legacyAlgorithms !== false,
    startupSnippetId: host?.startupSnippetId ?? "",
    jumpHostId: host?.jumpHostId ?? "",
    credentialId: host?.credentialId ?? "",
  };
}

/**
 * Right panel to view/edit a host (Termius "Host Details"). Host fields are saved
 * automatically (debounced) to the backend store; the password is committed only on
 * blur, Enter, Connect or panel close — never per keystroke — and goes encrypted to
 * the local keychain. The backend never returns it, so the field is never bound to
 * the host data (that was the "one character at a time" bug).
 */
export function HostDetails({ host, isNew, onCreated, onClose }: { host?: Host; isNew?: boolean; onCreated?: (id: string) => void; onClose: () => void }) {
  const { state } = useAppState();
  const [draft, setDraft] = useState<Draft>(() => toDraft(host));
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [more, setMore] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const [createdId, setCreatedId] = useState(host?.id);
  const moreBtn = useRef<HTMLButtonElement>(null);
  const timer = useRef<number | undefined>(undefined);
  const draftRef = useRef(draft);
  const changedRef = useRef(false);
  draftRef.current = draft;

  const id = host?.id ?? createdId;
  const freshHost = id ? state.hosts.find((item) => item.id === id) : undefined;
  // "hasPassword": a password credential is linked to this host (the secret itself never comes back)
  const passwordCredential = freshHost?.credentialId ? state.credentials.find((c) => c.id === freshHost.credentialId && c.type === "password") : undefined;
  const linkedCredential = freshHost?.credentialId ? state.credentials.find((c) => c.id === freshHost.credentialId) : undefined;

  // Keeps draft.credentialId in sync with what the backend has: savePassword
  // links/unlinks credentials outside this draft, and a stale id here would make
  // the next auto-save clear the link (or fail on a removed credential).
  const linkedCredentialId = freshHost?.credentialId ?? "";
  useEffect(() => {
    setDraft((current) => (current.credentialId === linkedCredentialId ? current : { ...current, credentialId: linkedCredentialId }));
  }, [linkedCredentialId]);

  // pending password, flushed when the panel closes or switches host
  const pending = useRef<{ host?: Host; password: string }>({ password: "" });
  pending.current = { host: freshHost, password };

  const up = (p: Partial<Draft>) => {
    changedRef.current = true;
    setDraft((current) => ({ ...current, ...p }));
  };

  const persist = async (): Promise<Host | undefined> => {
    const current = draftRef.current;
    if (!current.address.trim()) return undefined;
    const payload = {
      id,
      label: current.label.trim() || current.address.trim(),
      address: current.address.trim(),
      port: Number(current.port) || (current.protocol === "telnet" ? 23 : 22),
      telnetPort: current.telnetPort ? Number(current.telnetPort) : undefined,
      protocol: current.protocol,
      username: current.username.trim(),
      groupPath: current.groupPath.trim() || undefined,
      tags: current.tags.split(/[;,]/).map((t) => t.trim()).filter(Boolean),
      backspace: current.backspace,
      agentForwarding: current.agentForwarding,
      legacyAlgorithms: current.legacyAlgorithms,
      startupSnippetId: current.startupSnippetId || undefined,
      jumpHostId: current.jumpHostId || undefined,
      credentialId: current.credentialId || undefined,
    };
    try {
      const savedHost = await actions.saveHost(payload);
      setError("");
      setSaved(true);
      window.setTimeout(() => setSaved(false), 1500);
      if (!id && savedHost.id) {
        setCreatedId(savedHost.id);
        onCreated?.(savedHost.id);
      }
      return savedHost;
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Não foi possível salvar o host.");
      return undefined;
    }
  };

  /** The persisted host record, even when the pending snapshot predates the
   * last auto-save (typing a password right after the address, then blurring,
   * must not silently drop it while `pending.current.host` is still undefined). */
  const savedHostRef = () => {
    const hostId = createdId ?? host?.id;
    return hostId ? getAppState().hosts.find((item) => item.id === hostId) : undefined;
  };

  /** Sends the typed password once (blur, Enter or Connect) and empties the field. */
  const commitPassword = (target?: Host) => {
    const hostTarget = target ?? pending.current.host ?? savedHostRef();
    const value = pending.current.password.trim();
    if (!value || !hostTarget) return;
    void actions.savePassword(hostTarget, value);
    setPassword("");
    setShowPassword(false);
  };

  // auto-save (debounced) on field changes only — the password is NOT part of it
  useEffect(() => {
    if (!changedRef.current) return;
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => void persist(), 450);
    return () => window.clearTimeout(timer.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft]);

  // panel closed or switched host with a password still typed: commit it
  useEffect(
    () => () => {
      const p = pending.current;
      const target = p.host ?? savedHostRef();
      if (target && p.password.trim()) void actions.savePassword(target, p.password);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  const close = () => {
    window.clearTimeout(timer.current);
    const p = pending.current;
    const target = p.host ?? savedHostRef();
    if (target && p.password.trim()) void actions.savePassword(target, p.password);
    // the unmount cleanup must not repeat the commit
    pending.current = { host: p.host, password: "" };
    // a brand-new host whose fields were cleared again is removed instead of saved empty
    if (createdId && !draftRef.current.address.trim() && !draftRef.current.label.trim()) {
      void mutate("hosts:delete", { id: createdId }).catch(() => undefined);
    }
    onClose();
  };

  const connect = async () => {
    window.clearTimeout(timer.current);
    const savedHost = await persist();
    // persist() already showed the error inline; connecting with stale data
    // would open a session different from what the panel shows
    if (!savedHost) return;
    if (password.trim()) {
      await actions.savePassword(savedHost, password);
      setPassword("");
      setShowPassword(false);
    }
    const target = getAppState().hosts.find((item) => item.id === savedHost.id);
    if (target) actions.connectHost(target);
  };

  return (
    <aside aria-label="Host Details" className="flex w-[338px] shrink-0 flex-col border-l border-border bg-surface">
      <header className="flex h-[57px] shrink-0 items-center border-b border-border-toolbar pr-3 pl-4">
        <h2 className="flex-1 text-base font-semibold">{isNew && !id ? "New Host" : "Host Details"}</h2>
        <div className="relative">
          <button ref={moreBtn} aria-label="Mais ações" aria-expanded={menuOpen} onClick={() => setMenuOpen((o) => !o)} className="flex h-8 w-8 items-center justify-center rounded-md hover:bg-hover">
            <Icon name="more" size={18} />
          </button>
          <Popover open={menuOpen} onClose={() => setMenuOpen(false)} anchor={moreBtn} className="top-[calc(100%+4px)] right-0">
            <Dropdown
              items={[
                { id: "connect", label: "Connect", icon: "rocket" },
                { id: "open-csv", label: "Save hosts file", icon: "save" },
                ...(id ? [{ id: "duplicate", label: "Duplicate", icon: "copy" as const }] : []),
                ...(id ? [{ id: "remove", label: "Remove", icon: "trash" as const }] : []),
              ]}
              onSelect={(selected) => {
                setMenuOpen(false);
                if (selected === "connect") void connect();
                if (selected === "open-csv") actions.saveHostsFile();
                if (selected === "duplicate" && freshHost) void actions.duplicateHost(freshHost);
                if (selected === "remove" && freshHost) {
                  actions.deleteHost(freshHost);
                  onClose();
                }
              }}
            />
          </Popover>
        </div>
        <button aria-label="Fechar painel" title="Fechar" onClick={close} className="flex h-8 w-8 items-center justify-center rounded-md hover:bg-hover">
          <Icon name="panel-close" size={18} />
        </button>
      </header>

      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto py-4">
        <Block title="Address">
          <div className="flex items-center gap-2.5">
            <span className="flex h-[35px] w-[35px] shrink-0 items-center justify-center rounded-lg bg-accent">
              <Icon name="server" size={20} />
            </span>
            <Input autoFocus={isNew && !id} placeholder="IP or Hostname" value={draft.address} onChange={(e) => up({ address: e.target.value })} className="flex-1" />
          </div>
        </Block>

        <Block title="General">
          <div className="flex flex-col gap-2.5">
            <Input placeholder="Label" value={draft.label} onChange={(e) => up({ label: e.target.value })} />
            <Input icon="group" placeholder="Parent Group" list="host-groups" value={draft.groupPath} onChange={(e) => up({ groupPath: e.target.value })} />
            <datalist id="host-groups">
              {[...new Set(state.groups.map((g) => g.name))].map((name) => (
                <option key={name} value={name} />
              ))}
            </datalist>
            <Input
              icon="tag"
              placeholder="Tags"
              value={draft.tags}
              onChange={(e) => up({ tags: e.target.value })}
              onBlur={() => up({ tags: draft.tags.split(/[;,]/).map((t) => t.trim()).filter(Boolean).join(", ") })}
            />
            <SelectLine icon="backspace" label="Backspace" value={draft.backspace} onChange={(v) => up({ backspace: v as Draft["backspace"] })}>
              {BACKSPACE.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.label}
                </option>
              ))}
            </SelectLine>
          </div>
        </Block>

        <Block>
          <div className="flex items-center gap-2 text-sm font-semibold">
            <select
              aria-label="Protocolo"
              value={draft.protocol}
              onChange={(e) => {
                const protocol = e.target.value as Protocol;
                up({ protocol, port: String(protocol === "telnet" ? 23 : 22) });
              }}
              className="bg-transparent text-sm font-semibold outline-none [&>option]:bg-surface"
            >
              <option value="ssh">SSH</option>
              <option value="telnet">Telnet</option>
            </select>
            on
            <input
              aria-label="Porta"
              inputMode="numeric"
              value={draft.port}
              placeholder="22"
              onChange={(e) => up({ port: e.target.value.replace(/\D/g, "").slice(0, 5) })}
              className="h-[30px] w-[78px] rounded-lg border border-border-empty bg-transparent px-2.5 font-normal outline-none focus:border-accent-ring"
            />
            port
          </div>
          <div className="my-3.5 h-px bg-border-empty" />
          <h3 className="mb-2.5 text-sm font-semibold">Credentials</h3>
          <div className="flex flex-col gap-2.5">
            <Input icon="person" placeholder="Username" value={draft.username} onChange={(e) => up({ username: e.target.value })} autoComplete="off" />
            <Input
              icon="lock"
              placeholder={passwordCredential ? "Senha salva — digite para trocar" : "Password"}
              type={showPassword ? "text" : "password"}
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              onBlur={() => commitPassword()}
              onKeyDown={(e) => e.key === "Enter" && commitPassword()}
              title="Fica cifrada no keyring do sistema; nunca vai para o CSV"
              right={
                password ? (
                  <button
                    type="button"
                    aria-label={showPassword ? "Ocultar senha" : "Mostrar senha"}
                    onMouseDown={(e) => e.preventDefault() /* keeps focus: no commit while toggling */}
                    onClick={() => setShowPassword((v) => !v)}
                    className="text-fg-muted hover:text-fg"
                  >
                    <Icon name={showPassword ? "eye" : "eye-off"} size={16} />
                  </button>
                ) : passwordCredential ? (
                  <button type="button" aria-label="Remover senha salva" title="Remover senha salva" onClick={() => freshHost && actions.savePassword(freshHost, "")} className="text-fg-muted hover:text-fg">
                    <Icon name="close" size={14} />
                  </button>
                ) : null
              }
            />
            <button onClick={actions.newKey} className="flex h-7 items-center gap-2 self-start rounded-md px-1 text-[13px] text-fg-secondary hover:text-fg">
              <Icon name="plus" size={14} />
              SSH ID, Key, Certificate, FIDO2
            </button>
            {linkedCredential && (
              <SelectLine icon="key" label="Credential" value={draft.credentialId} onChange={(v) => up({ credentialId: v })}>
                <option value="">Ask / SSH agent</option>
                {state.credentials.map((c: Credential) => (
                  <option key={c.id} value={c.id}>
                    {c.label} ({c.type})
                  </option>
                ))}
              </SelectLine>
            )}
          </div>
          <div className="my-3 h-px bg-border-empty" />
          <button onClick={() => setMore((m) => !m)} aria-expanded={more} className="flex items-center gap-1 text-[13px] text-fg-secondary hover:text-fg">
            {more ? "Show less" : "Show more"}
            <Icon name={more ? "chevron-up" : "chevron-down"} size={14} />
          </button>
          {more && (
            <div className="mt-3 flex flex-col gap-2.5">
              <label className="flex h-[35px] items-center justify-between text-sm">
                Agent forwarding
                <input type="checkbox" checked={draft.agentForwarding} onChange={(e) => up({ agentForwarding: e.target.checked })} className="h-4 w-4 accent-[#317039]" />
              </label>
              <label className="flex h-[35px] items-center justify-between text-sm">
                Legacy algorithms
                <input type="checkbox" checked={draft.legacyAlgorithms} onChange={(e) => up({ legacyAlgorithms: e.target.checked })} className="h-4 w-4 accent-[#317039]" title="Equipamentos antigos (switches/roteadores) que só negociam algoritmos SSH legados. Ligado por padrão." />
              </label>
              <SelectLine icon="braces" label="Startup snippet" value={draft.startupSnippetId} onChange={(v) => up({ startupSnippetId: v })}>
                <option value="">None</option>
                {state.snippets.map((snippet) => (
                  <option key={snippet.id} value={snippet.id}>
                    {snippet.label}
                  </option>
                ))}
              </SelectLine>
              <SelectLine icon="forward" label="Jump host" value={draft.jumpHostId} onChange={(v) => up({ jumpHostId: v })}>
                <option value="">None</option>
                {state.hosts.filter((item) => item.id !== id && item.protocol === "ssh").map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.label}
                  </option>
                ))}
              </SelectLine>
            </div>
          )}
        </Block>

        {draft.telnetPort ? (
          <Block>
            <div className="flex items-center gap-2 text-sm font-semibold">
              Telnet on
              <input
                aria-label="Porta Telnet"
                inputMode="numeric"
                value={draft.telnetPort}
                placeholder="23"
                onChange={(e) => up({ telnetPort: e.target.value.replace(/\D/g, "").slice(0, 5) })}
                className="h-[30px] w-[78px] rounded-lg border border-border-empty bg-transparent px-2.5 font-normal outline-none focus:border-accent-ring"
              />
              port
              <button aria-label="Remover Telnet" title="Remover Telnet" onClick={() => up({ telnetPort: "" })} className="ml-auto text-fg-muted hover:text-fg">
                <Icon name="close" size={14} />
              </button>
            </div>
          </Block>
        ) : (
          <button onClick={() => up({ telnetPort: "23" })} className="mx-4 flex h-[37px] shrink-0 items-center justify-center gap-2 rounded-xl bg-hover text-sm font-semibold hover:bg-input">
            <Icon name="plus-circle" size={17} />
            Add Telnet
          </button>
        )}

        {error && <p className="mx-4 rounded-lg bg-[#3a1d1d] px-3 py-2 text-xs text-[#f2a0a0] select-text">{error}</p>}
      </div>

      <div className="shrink-0 p-4 pt-3">
        <button
          disabled={!draft.address.trim()}
          onClick={() => void connect()}
          className="flex h-9 w-full items-center justify-center gap-2 rounded-lg text-sm font-semibold disabled:bg-button-muted disabled:text-fg-muted enabled:bg-accent enabled:hover:bg-accent-hover"
        >
          Connect
          {saved && <Icon name="check" size={14} className="text-accent-light" />}
        </button>
      </div>
    </aside>
  );
}
