import { useState, type FormEvent } from "react";
import type { Credential, Forwarding, Group, Host, Snippet } from "../../../shared/types";
import { actions } from "../actions";
import { useAppState, mutate } from "../data/appStore";
import { closeModal, useModal } from "../data/uiStore";
import { Modal, Field, FormButtons, FormError, inputClass } from "./Modal";
import { validatePort } from "../utils/host";

const errorMessage = (error: unknown) => (error instanceof Error ? error.message : String(error));
const portNumber = validatePort;

function HostForm({ host }: { host?: Host }) {
  const { state } = useAppState();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [type, setType] = useState<"ssh" | "telnet">(host?.protocol === "telnet" ? "telnet" : "ssh");
  const [port, setPort] = useState(String(host?.port ?? (host?.protocol === "telnet" ? 23 : 22)));
  const credentials = state.credentials;
  const groups = [...new Set(state.hosts.map((item) => item.groupPath).filter(Boolean))] as string[];

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    const data = new FormData(event.currentTarget);
    try {
      const address = String(data.get("address") ?? "").trim();
      if (!address) throw new Error("Informe o hostname ou IP.");
      const label = String(data.get("label") ?? "").trim() || address;
      await mutate("hosts:upsert", {
        id: host?.id,
        label,
        address,
        port: portNumber(String(data.get("port") || (type === "ssh" ? 22 : 23))),
        protocol: type,
        username: String(data.get("username") ?? "").trim(),
        legacyAlgorithms: data.get("legacyAlgorithms") === "on",
        groupPath: String(data.get("groupPath") ?? "").trim(),
        tags: String(data.get("tags") ?? "").split(/[;,]/).map((tag) => tag.trim()).filter(Boolean),
        credentialId: String(data.get("credentialId") ?? "") || undefined,
        jumpHostId: String(data.get("jumpHostId") ?? "") || undefined,
        startupSnippetId: String(data.get("startupSnippetId") ?? "") || undefined,
      });
      closeModal();
    } catch (reason) {
      setError(errorMessage(reason));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal title={host ? "Edit host" : "New host"} description="Configure uma conexão reutilizável. Credenciais ficam no Keychain local." onClose={closeModal} wide>
      <form onSubmit={submit} className="grid grid-cols-2 gap-4">
        <Field label="Label"><input name="label" defaultValue={host?.label} className={inputClass} placeholder="Production server" maxLength={160} /></Field>
        <Field label="Hostname / IP"><input name="address" defaultValue={host?.address} className={inputClass} placeholder="server.example.com" required autoComplete="off" /></Field>
        <Field label="Protocol"><select name="protocol" value={type} onChange={(event) => { const next = event.target.value as "ssh" | "telnet"; setType(next); setPort(next === "ssh" ? "22" : "23"); }} className={inputClass}><option value="ssh">SSH</option><option value="telnet">Telnet (not encrypted)</option></select></Field>
        <Field label="Port"><input name="port" type="number" min={1} max={65535} value={port} onChange={(event) => setPort(event.target.value)} className={inputClass} required /></Field>
        <Field label="Username"><input name="username" defaultValue={host?.username} className={inputClass} autoComplete="off" /></Field>
        {type === "ssh" && <Field label="Compatibility" hint="Equipamentos antigos (switches/roteadores) que só suportam algoritmos SSH legados. Ligado por padrão."><label className="flex h-full items-center gap-2 text-sm text-[#aeb6cf]"><input type="checkbox" name="legacyAlgorithms" defaultChecked={host?.legacyAlgorithms !== false} className="accent-[#4f7cff]" /> Usar algoritmos legados</label></Field>}
        <Field label="Credential"><select name="credentialId" defaultValue={host?.credentialId ?? ""} className={inputClass}><option value="">Ask / SSH agent</option>{credentials.map((credential) => <option key={credential.id} value={credential.id}>{credential.label} ({credential.type})</option>)}</select></Field>
        <Field label="Group" hint="Use / para subgrupos. Ex.: Clientes/Produção"><input name="groupPath" defaultValue={host?.groupPath} list="host-groups" className={inputClass} /><datalist id="host-groups">{groups.map((group) => <option key={group} value={group} />)}</datalist></Field>
        <Field label="Tags" hint="Separe por vírgula ou ponto e vírgula"><input name="tags" defaultValue={host?.tags.join(", ")} className={inputClass} /></Field>
        <Field label="Jump host"><select name="jumpHostId" defaultValue={host?.jumpHostId ?? ""} className={inputClass}><option value="">None</option>{state.hosts.filter((item) => item.id !== host?.id && item.protocol === "ssh").map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}</select></Field>
        <Field label="Startup snippet"><select name="startupSnippetId" defaultValue={host?.startupSnippetId ?? ""} className={inputClass}><option value="">None</option>{state.snippets.map((snippet) => <option key={snippet.id} value={snippet.id}>{snippet.label}</option>)}</select></Field>
        <FormError>{error}</FormError>
        <div className="col-span-full flex items-center justify-between">
          {host ? <button type="button" onClick={() => { closeModal(); actions.deleteHost(host); }} className="text-xs text-[#e4a6a6] hover:underline">Delete host</button> : <span />}
          {host && <button type="button" onClick={() => { closeModal(); actions.connectHost(host); }} className="rounded-lg bg-accent px-4 py-2 text-xs font-semibold hover:bg-accent-hover">Connect</button>}
        </div>
        <FormButtons onCancel={closeModal} busy={busy} />
      </form>
    </Modal>
  );
}

function GroupForm({ group }: { group?: Group }) {
  const { state } = useAppState();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setBusy(true);
    try {
      const name = String(data.get("name") ?? "").trim();
      if (!name || name.includes("/")) throw new Error("Informe um nome de grupo válido, sem /.");
      await mutate("groups:upsert", { id: group?.id, name, parentId: String(data.get("parentId") ?? "") || undefined });
      closeModal();
    } catch (reason) { setError(errorMessage(reason)); } finally { setBusy(false); }
  };
  return <Modal title={group ? "Edit group" : "New group"} onClose={closeModal}><form onSubmit={submit} className="flex flex-col gap-4">
    <Field label="Name"><input name="name" defaultValue={group?.name} className={inputClass} required maxLength={100} /></Field>
    <Field label="Parent group"><select name="parentId" defaultValue={group?.parentId ?? ""} className={inputClass}><option value="">None</option>{state.groups.filter((item) => item.id !== group?.id).map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></Field>
    <FormError>{error}</FormError><FormButtons onCancel={closeModal} busy={busy} />
  </form></Modal>;
}

function CredentialForm({ credential, generate = false }: { credential?: Credential; generate?: boolean }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [mode, setMode] = useState<"store" | "generate">(generate ? "generate" : "store");
  const [type, setType] = useState<"password" | "key">(credential?.type ?? "key");
  const [keyType, setKeyType] = useState<"ssh-ed25519" | "ssh-rsa">("ssh-ed25519");
  const [keyName, setKeyName] = useState("");
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setBusy(true); setError("");
    try {
      const label = String(data.get("label") ?? "").trim();
      if (!label) throw new Error("Informe um nome para a credencial.");
      const username = String(data.get("username") ?? "").trim();
      if (mode === "generate") {
        await mutate("credentials:generate", { label, username, type: keyType, ...(keyType === "ssh-rsa" ? { bits: Number(data.get("bits") || 4096) } : {}), passphrase: String(data.get("passphrase") ?? "") || undefined });
      } else {
        const privateKey = String(data.get("privateKey") ?? "");
        const password = String(data.get("password") ?? "");
        if (!credential && type === "key" && !privateKey.trim()) throw new Error("Cole ou selecione uma chave privada OpenSSH.");
        if (!credential && type === "password" && !password) throw new Error("Informe a senha.");
        await mutate("credentials:upsert", { id: credential?.id, type, label, username, privateKey: privateKey || undefined, password: password || undefined, passphrase: String(data.get("passphrase") ?? "") || undefined });
      }
      closeModal();
    } catch (reason) { setError(errorMessage(reason)); } finally { setBusy(false); }
  };
  const readKey = async (file?: File) => {
    if (!file) return;
    if (file.size > 1024 * 1024) { setError("A chave excede o limite de 1 MB."); return; }
    const text = await file.text();
    const textarea = document.querySelector<HTMLTextAreaElement>("textarea[name='privateKey']");
    if (textarea) textarea.value = text;
    setKeyName(file.name);
  };
  return <Modal title={credential ? "Edit credential" : mode === "generate" ? "Generate key" : "New credential"} description="O segredo é cifrado pelo sistema operacional e nunca entra no CSV." onClose={closeModal} wide><form onSubmit={submit} className="grid grid-cols-2 gap-4">
    {!credential && <div className="col-span-full flex rounded-lg bg-input p-1"><button type="button" onClick={() => setMode("store")} className={`h-8 flex-1 rounded-md text-sm ${mode === "store" ? "bg-button" : "text-fg-secondary"}`}>Store credential</button><button type="button" onClick={() => setMode("generate")} className={`h-8 flex-1 rounded-md text-sm ${mode === "generate" ? "bg-button" : "text-fg-secondary"}`}>Generate SSH key</button></div>}
    <Field label="Label"><input name="label" defaultValue={credential?.label} className={inputClass} required /></Field>
    <Field label="Default username"><input name="username" defaultValue={credential?.username} className={inputClass} autoComplete="off" /></Field>
    {mode === "store" && <Field label="Credential type" className="col-span-full"><select value={type} disabled={Boolean(credential)} onChange={(event) => setType(event.target.value as "password" | "key")} className={inputClass}><option value="key">SSH private key</option><option value="password">Password</option></select></Field>}
    {mode === "generate" && <><Field label="Algorithm"><select name="keyType" value={keyType} onChange={(event) => setKeyType(event.target.value as "ssh-ed25519" | "ssh-rsa")} className={inputClass}><option value="ssh-ed25519">Ed25519 (recommended)</option><option value="ssh-rsa">RSA</option></select></Field>{keyType === "ssh-rsa" ? <Field label="RSA bits"><input name="bits" type="number" min={2048} max={8192} step={1024} defaultValue={4096} className={inputClass} /></Field> : <span />}</>}
    {(mode === "generate" || type === "key") && <Field label={credential ? "New passphrase (leave blank to keep)" : "Passphrase (optional)"} className="col-span-full"><input name="passphrase" type="password" className={inputClass} autoComplete="new-password" /></Field>}
    {mode === "store" && type === "key" && <><Field label="Private key" className="col-span-full"><textarea name="privateKey" rows={8} className={`${inputClass} h-auto resize-y py-3 font-mono text-xs leading-5`} placeholder="-----BEGIN OPENSSH PRIVATE KEY-----" spellCheck={false} /></Field><div className="col-span-full -mt-2 flex items-center gap-3"><label className="cursor-pointer rounded-md bg-button px-3 py-2 text-xs font-medium hover:bg-input">Choose key file…<input type="file" className="hidden" onChange={(event) => void readKey(event.target.files?.[0])} /></label><span className="text-xs text-fg-secondary">{keyName || (credential ? "Leave blank to keep the current key" : "OpenSSH, PEM or PuTTY formats supported by ssh2")}</span></div></>}
    {mode === "store" && type === "password" && <Field label={credential ? "New password (leave blank to keep)" : "Password"} className="col-span-full"><input name="password" type="password" className={inputClass} autoComplete="new-password" /></Field>}
    <FormError>{error}</FormError>{credential && <div className="col-span-full"><button type="button" onClick={() => { closeModal(); actions.deleteCredential(credential); }} className="text-xs text-[#e4a6a6] hover:underline">Delete credential</button></div>}<FormButtons onCancel={closeModal} busy={busy} submitLabel={mode === "generate" ? "Generate" : "Save"} />
  </form></Modal>;
}

function SnippetForm({ snippet }: { snippet?: Snippet }) {
  const [busy, setBusy] = useState(false); const [error, setError] = useState("");
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault(); const data = new FormData(event.currentTarget); setBusy(true);
    try {
      const label = String(data.get("label") ?? "").trim(); const command = String(data.get("command") ?? "");
      if (!label || !command.trim()) throw new Error("Informe o nome e o comando.");
      await mutate("snippets:upsert", { id: snippet?.id, label, command, description: String(data.get("description") ?? "").trim(), tags: String(data.get("tags") ?? "").split(/[;,]/).map((tag) => tag.trim()).filter(Boolean) });
      closeModal();
    } catch (reason) { setError(errorMessage(reason)); } finally { setBusy(false); }
  };
  return <Modal title={snippet ? "Edit snippet" : "New snippet"} description="Salve comandos e scripts para executar em uma ou mais sessões." onClose={closeModal} wide><form onSubmit={submit} className="grid grid-cols-2 gap-4">
    <Field label="Label"><input name="label" defaultValue={snippet?.label} className={inputClass} required /></Field><Field label="Tags"><input name="tags" defaultValue={snippet?.tags.join(", ")} className={inputClass} /></Field>
    <Field label="Description" className="col-span-full"><input name="description" defaultValue={snippet?.description} className={inputClass} /></Field>
    <Field label="Command / script" className="col-span-full"><textarea name="command" defaultValue={snippet?.command} rows={10} className={`${inputClass} h-auto resize-y py-3 font-mono text-xs leading-5`} required spellCheck={false} /></Field>
    <FormError>{error}</FormError><FormButtons onCancel={closeModal} busy={busy} />
  </form></Modal>;
}

function ForwardingForm({ forwarding, forwardingType = "local" }: { forwarding?: Forwarding; forwardingType?: Forwarding["type"] }) {
  const { state } = useAppState(); const [busy, setBusy] = useState(false); const [error, setError] = useState(""); const [type, setType] = useState(forwarding?.type ?? forwardingType);
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault(); const data = new FormData(event.currentTarget); setBusy(true);
    try {
      const label = String(data.get("label") ?? "").trim(); const hostId = String(data.get("hostId") ?? "");
      if (!label || !hostId) throw new Error("Informe o nome e o host SSH.");
      await mutate("forwardings:upsert", { id: forwarding?.id, label, type, hostId, bindAddress: String(data.get("bindAddress") ?? "").trim() || "127.0.0.1", bindPort: portNumber(String(data.get("bindPort"))), targetAddress: String(data.get("targetAddress") ?? "").trim(), targetPort: type === "dynamic" ? 0 : portNumber(String(data.get("targetPort"))) });
      closeModal();
    } catch (reason) { setError(errorMessage(reason)); } finally { setBusy(false); }
  };
  return <Modal title={forwarding ? "Edit forwarding" : "New forwarding"} description="O túnel só permanece ativo enquanto o RemoteSSH estiver aberto." onClose={closeModal} wide><form onSubmit={submit} className="grid grid-cols-2 gap-4">
    <Field label="Label"><input name="label" defaultValue={forwarding?.label} className={inputClass} required /></Field><Field label="Type"><select value={type} onChange={(event) => setType(event.target.value as Forwarding["type"])} className={inputClass}><option value="local">Local</option><option value="remote">Remote</option><option value="dynamic">Dynamic (SOCKS5)</option></select></Field>
    <Field label="SSH host" className="col-span-full"><select name="hostId" defaultValue={forwarding?.hostId} className={inputClass} required><option value="">Select a host…</option>{state.hosts.filter((host) => host.protocol === "ssh").map((host) => <option key={host.id} value={host.id}>{host.label} — {host.address}</option>)}</select></Field>
    <Field label={type === "remote" ? "Remote bind address" : "Local bind address"}><input name="bindAddress" defaultValue={forwarding?.bindAddress ?? "127.0.0.1"} className={inputClass} required /></Field><Field label={type === "remote" ? "Remote bind port" : "Local bind port"}><input name="bindPort" type="number" min={1} max={65535} defaultValue={forwarding?.bindPort ?? 8080} className={inputClass} required /></Field>
    {type !== "dynamic" && <><Field label="Target hostname"><input name="targetAddress" defaultValue={forwarding?.targetAddress ?? "127.0.0.1"} className={inputClass} required /></Field><Field label="Target port"><input name="targetPort" type="number" min={1} max={65535} defaultValue={forwarding?.targetPort ?? 8080} className={inputClass} required /></Field></>}
    <FormError>{error}</FormError><FormButtons onCancel={closeModal} busy={busy} />
  </form></Modal>;
}

function SnippetRunForm({ snippet }: { snippet: Snippet }) {
  const { state } = useAppState(); const [selected, setSelected] = useState<string[]>([]);
  const hosts = state.hosts.filter((host) => host.protocol === "ssh");
  return <Modal title={`Run “${snippet.label}”`} description="Uma nova sessão será aberta para cada host. O comando será enviado somente após a conexão." onClose={closeModal}><div className="flex flex-col gap-4"><pre className="max-h-36 overflow-auto rounded-lg bg-content p-3 font-mono text-xs whitespace-pre-wrap select-text">{snippet.command}</pre><div className="max-h-64 overflow-y-auto rounded-lg border border-border">{hosts.map((host) => <label key={host.id} className="flex items-center gap-3 border-b border-border px-3 py-2 text-sm last:border-0 hover:bg-input"><input type="checkbox" checked={selected.includes(host.id)} onChange={() => setSelected((items) => items.includes(host.id) ? items.filter((id) => id !== host.id) : [...items, host.id])} />{host.label}<span className="ml-auto text-xs text-fg-secondary">{host.address}</span></label>)}{!hosts.length && <p className="p-4 text-sm text-fg-secondary">Nenhum host SSH configurado.</p>}</div><div className="flex justify-end gap-2"><button onClick={closeModal} className="h-9 px-4 text-sm text-fg-secondary">Cancel</button><button disabled={!selected.length} onClick={() => { const targets = hosts.filter((host) => selected.includes(host.id)); closeModal(); void actions.runSnippetOnHosts(snippet, targets); }} className="h-9 rounded-lg bg-accent px-4 text-sm font-semibold disabled:opacity-50">Run on {selected.length || ""} host{selected.length === 1 ? "" : "s"}</button></div></div></Modal>;
}

function SftpPicker() {
  const { state } = useAppState(); const hosts = state.hosts.filter((host) => host.protocol === "ssh");
  return <Modal title="Open SFTP" description="Selecione o host SSH para gerenciar arquivos." onClose={closeModal}><div className="flex max-h-96 flex-col gap-1 overflow-y-auto">{hosts.map((host) => <button key={host.id} onClick={() => { closeModal(); void actions.connectSftp(host); }} className="flex items-center rounded-lg px-3 py-3 text-left hover:bg-input"><span className="min-w-0"><span className="block truncate text-sm font-medium">{host.label}</span><span className="block truncate text-xs text-fg-secondary">{host.username ? `${host.username}@` : ""}{host.address}</span></span></button>)}{!hosts.length && <p className="py-6 text-center text-sm text-fg-secondary">Cadastre um host SSH primeiro.</p>}</div></Modal>;
}

function SerialForm() {
  const [error, setError] = useState(""); const [busy, setBusy] = useState(false);
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault(); const data = new FormData(event.currentTarget); const path = String(data.get("path") ?? "").trim();
    try { if (!path) throw new Error("Informe a porta serial, por exemplo /dev/ttyUSB0."); const baudRate = Number(data.get("baudRate")); if (!Number.isInteger(baudRate) || baudRate <= 0) throw new Error("Baud rate inválido."); setBusy(true); closeModal(); void actions.connectSerial({ path, baudRate }); } catch (reason) { setError(errorMessage(reason)); setBusy(false); }
  };
  return <Modal title="New serial connection" onClose={closeModal}><form onSubmit={submit} className="flex flex-col gap-4"><Field label="Serial port" hint="Ex.: /dev/ttyUSB0 ou /dev/ttyACM0. O usuário precisa ter permissão de acesso ao dispositivo."><input name="path" className={inputClass} placeholder="/dev/ttyUSB0" required /></Field><Field label="Baud rate"><select name="baudRate" defaultValue="115200" className={inputClass}>{[9600,19200,38400,57600,115200].map((rate) => <option key={rate} value={rate}>{rate}</option>)}</select></Field><FormError>{error}</FormError><FormButtons onCancel={closeModal} busy={busy} submitLabel="Connect" /></form></Modal>;
}

export function AppModals() {
  const modal = useModal(); const { state } = useAppState();
  if (!modal) return null;
  if (modal.type === "host") return <HostForm host={modal.host} />;
  if (modal.type === "group") return <GroupForm group={modal.group} />;
  if (modal.type === "credential") return <CredentialForm credential={modal.credential} generate={modal.generate} />;
  if (modal.type === "snippet") return <SnippetForm snippet={modal.snippet} />;
  if (modal.type === "forwarding") return <ForwardingForm forwarding={modal.forwarding} forwardingType={modal.forwardingType} />;
  if (modal.type === "snippet-run") return <SnippetRunForm snippet={modal.snippet} />;
  if (modal.type === "sftp-picker") return <SftpPicker />;
  if (modal.type === "serial") return <SerialForm />;
  if (modal.type === "known-host") return <Modal title={modal.knownHost.hostname} description="Chave pública confiável para conexões SSH." onClose={closeModal}><div className="flex flex-col gap-4"><dl className="grid grid-cols-[100px_1fr] gap-3 text-sm"><dt className="text-fg-secondary">Port</dt><dd>{modal.knownHost.port}</dd><dt className="text-fg-secondary">Type</dt><dd>{modal.knownHost.keyType}</dd><dt className="text-fg-secondary">Fingerprint</dt><dd className="break-all font-mono text-xs">{modal.knownHost.fingerprint}</dd></dl><div className="flex justify-end"><button onClick={() => { closeModal(); actions.deleteKnownHost(modal.knownHost); }} className="h-9 rounded-lg px-4 text-sm text-[#e4a6a6] hover:bg-input">Delete trusted key</button></div></div></Modal>;
  if (modal.type === "log") {
    const current = state.logs.find((log) => log.id === modal.log.id) ?? modal.log;
    return <Modal title={`Session — ${current.hostLabel}`} description={new Date(current.startedAt).toLocaleString()} onClose={closeModal} wide><div className="flex flex-col gap-4"><pre className="max-h-[55vh] overflow-auto rounded-lg bg-content p-4 font-mono text-xs leading-5 whitespace-pre-wrap select-text">{current.content || "Nenhuma saída foi registrada."}</pre><div className="flex justify-end gap-2"><button onClick={() => actions.deleteLog(current)} className="h-9 px-4 text-sm text-[#e4a6a6]">Delete</button><button onClick={() => void actions.exportLog(current)} className="h-9 rounded-lg bg-button px-4 text-sm">Export .log</button></div></div></Modal>;
  }
  return <Modal title="RemoteSSH" onClose={closeModal}><div className="text-sm leading-6 text-fg-secondary"><p className="font-semibold text-fg">RemoteSSH</p><p className="mt-2">Cliente SSH desktop local, sem login, sem nuvem e sem telemetria.</p><p className="mt-3">Seus dados ficam neste computador. Senhas e chaves são protegidos pelo keyring do sistema (Secret Service/GNOME Keyring).</p><p className="mt-3 text-xs">Documentação e código: github.com/joao-eder/RemoteSSH</p></div></Modal>;
}
