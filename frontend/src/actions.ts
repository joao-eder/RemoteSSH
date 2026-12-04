import type { AppMenuAction } from "./components/TitleBar";
import { toast } from "./components/Toast";
import { mutate, refreshState } from "./data/appStore";
import { closeSftp as resetSftp, closeTerminal, openTerminal, showLibrary, showSettings, showSftp } from "./data/terminalStore";
import { openModal } from "./data/uiStore";
import { invoke, onEvent } from "./platform";
import { normalizeQuickConnect } from "./utils/host";
import type {
  Forwarding,
  Group,
  Host,
  KnownHost,
  SessionLog,
  Snippet,
  TerminalOpenInput,
} from "../../shared/types";

async function run(action: () => unknown | Promise<unknown>, success?: string) {
  try {
    await action();
    if (success) toast(success);
  } catch (error) {
    toast(error instanceof Error ? error.message : "Não foi possível concluir a operação.", true);
  }
}

async function startTerminal(input: TerminalOpenInput, title?: string) {
  await run(async () => {
    await openTerminal(input, title);
  });
}

function waitForTerminal(sessionId: string, initiallyConnected: boolean, timeoutMs = 45_000) {
  if (initiallyConnected) return Promise.resolve();
  return new Promise<void>((resolve, reject) => {
    let dispose: () => void = () => {};
    const finish = (error?: Error) => {
      window.clearTimeout(timer);
      dispose();
      if (error) reject(error);
      else resolve();
    };
    const timer = window.setTimeout(() => finish(new Error("Tempo esgotado aguardando a conexão do terminal.")), timeoutMs);
    dispose = onEvent("terminal:status", (event) => {
      if (event.sessionId !== sessionId) return;
      if (event.status === "connected") finish();
      else if (event.status === "error" || event.status === "closed") finish(new Error(event.message || "A sessão foi encerrada antes de conectar."));
    });
  });
}

async function writeWhenConnected(sessionId: string, initiallyConnected: boolean, command: string) {
  await waitForTerminal(sessionId, initiallyConnected);
  await invoke("terminal:write", { sessionId, data: command });
}

function confirmDelete(label: string) {
  return window.confirm(`Excluir “${label}”? Esta ação não pode ser desfeita.`);
}

export const actions = {
  appMenu: (action: AppMenuAction) => {
    if (action === "settings") showSettings();
    else if (action === "help" || action === "about") openModal({ type: "about" });
    else if (action === "exit") void run(() => invoke("window:close"));
    else if (["copy", "cut", "paste", "select-all"].includes(action)) void run(() => invoke(`edit:${action}`));
    else if (["reload", "toggle-fullscreen", "zoom-in", "zoom-out", "reset-zoom"].includes(action)) void run(() => invoke(`view:${action}`));
    else if (action === "minimize" || action === "maximize") void run(() => invoke(`window:${action}`));
  },

  openHostsFile: () => run(() => mutate("csv:open", { mode: "open" }), "Arquivo de hosts aberto."),
  importHostsCsv: () => run(() => mutate("csv:open", { mode: "import" }), "Hosts importados com sucesso."),
  saveHostsFile: () => run(() => mutate("csv:save"), "Arquivo de hosts salvo."),
  exportHostsCsv: () => run(() => mutate("csv:export"), "CSV exportado com sucesso."),
  downloadCsvTemplate: () => run(() => invoke("csv:template"), "Modelo CSV salvo."),

  openSftp: () => openModal({ type: "sftp-picker" }),
  connectSftp: (host: Host) =>
    run(async () => {
      const terminal = await openTerminal({ kind: "ssh", hostId: host.id }, host.label);
      await waitForTerminal(terminal.id, terminal.status === "connected");
      const result = await invoke<{ sessionId: string }>("sftp:open", { sessionId: terminal.id });
      showSftp({ sessionId: result.sessionId, hostId: host.id, title: host.label });
    }),
  closeSftp: (sessionId: string) => run(async () => {
    try { await invoke("sftp:close", { sessionId }); } finally { resetSftp(); }
  }),
  newTab: () => startTerminal({ kind: "local" }, "Local Terminal"),
  notifications: () => { showLibrary(); window.location.hash = "logs"; },
  minimize: () => run(() => invoke("window:minimize")),
  maximize: () => run(() => invoke("window:maximize")),
  close: () => run(() => invoke("window:close")),

  quickConnect: (target: string) => {
    try {
      const normalized = normalizeQuickConnect(target);
      void startTerminal({ kind: "ssh", target: normalized }, normalized);
    } catch (error) {
      toast(error instanceof Error ? error.message : "Destino SSH inválido.", true);
    }
  },
  newHost: () => openModal({ type: "host" }),
  editHost: (host: Host) => openModal({ type: "host", host }),
  deleteHost: (host: Host) => {
    if (confirmDelete(host.label)) void run(() => mutate("hosts:delete", { id: host.id }), "Host excluído.");
  },
  newGroup: () => openModal({ type: "group" }),
  editGroup: (group: Group) => openModal({ type: "group", group }),
  deleteGroup: (group: Group) => {
    if (confirmDelete(group.name)) void run(() => mutate("groups:delete", { id: group.id }), "Grupo excluído.");
  },
  openLocalTerminal: () => startTerminal({ kind: "local" }, "Local Terminal"),
  openSerial: () => openModal({ type: "serial" }),
  connectSerial: (path: string, baudRate: number) => startTerminal({ kind: "serial", serial: { path, baudRate } }, path),
  selectHost: (host: Host) => openModal({ type: "host", host }),
  connectHost: (host: Host) => {
    if (!host.address) {
      toast("Configure o endereço deste host antes de conectar.", true);
      return;
    }
    void startTerminal({ kind: host.protocol === "telnet" ? "telnet" : "ssh", hostId: host.id }, host.label);
  },

  newKey: () => openModal({ type: "credential" }),
  editCredential: (credential: import("../../shared/types").Credential) => openModal({ type: "credential", credential }),
  importKey: () => openModal({ type: "credential" }),
  generateKey: () => openModal({ type: "credential", generate: true }),
  deleteCredential: (id: string, label: string) => {
    if (confirmDelete(label)) void run(() => mutate("credentials:delete", { id }), "Credencial excluída.");
  },
  newCertificate: () => toast("Certificados SSH poderão ser adicionados como chaves no formato OpenSSH."),
  windowsHello: () => toast("As credenciais são protegidas pelo Secret Service/GNOME Keyring do Linux."),
  fido2: () => toast("Chaves FIDO2 exigem suporte do agente SSH do sistema."),

  newForwarding: (type: Forwarding["type"] = "local") => openModal({ type: "forwarding", forwardingType: type }),
  editForwarding: (forwarding: Forwarding) => openModal({ type: "forwarding", forwarding }),
  deleteForwarding: (forwarding: Forwarding) => {
    if (confirmDelete(forwarding.label)) void run(() => mutate("forwardings:delete", { id: forwarding.id }), "Encaminhamento excluído.");
  },
  toggleForwarding: (forwarding: Forwarding, active: boolean) =>
    run(() => invoke(active ? "forwardings:stop" : "forwardings:start", { id: forwarding.id }), active ? "Encaminhamento parado." : "Encaminhamento iniciado."),

  newSnippet: () => openModal({ type: "snippet" }),
  editSnippet: (snippet: Snippet) => openModal({ type: "snippet", snippet }),
  deleteSnippet: (snippet: Snippet) => {
    if (confirmDelete(snippet.label)) void run(() => mutate("snippets:delete", { id: snippet.id }), "Snippet excluído.");
  },
  newSnippetPackage: () => toast("Use tags para organizar pacotes de snippets nesta versão."),
  shellHistory: () => showSettings(),
  runSnippet: (snippet: Snippet) => openModal({ type: "snippet-run", snippet }),
  runSnippetOnHosts: (snippet: Snippet, hosts: Host[]) =>
    run(async () => {
      for (const host of hosts) {
        const terminal = await openTerminal({ kind: "ssh", hostId: host.id }, host.label);
        const command = snippet.command.endsWith("\n") ? snippet.command : `${snippet.command}\r`;
        await writeWhenConnected(terminal.id, terminal.status === "connected", command);
      }
    }, `${hosts.length} sessão(ões) aberta(s).`),

  importKnownHosts: () => run(() => mutate("knownHosts:import"), "Known hosts importados."),
  openKnownHost: (knownHost: KnownHost) => openModal({ type: "known-host", knownHost }),
  deleteKnownHost: (knownHost: KnownHost) => {
    if (confirmDelete(knownHost.hostname)) void run(() => mutate("knownHosts:delete", { id: knownHost.id }), "Known host excluído.");
  },

  openLog: (log: SessionLog) => openModal({ type: "log", log }),
  toggleLogSaved: (log: SessionLog) => run(() => mutate("logs:toggleSaved", { id: log.id })),
  deleteLog: (log: SessionLog) => {
    if (confirmDelete(log.hostLabel)) void run(() => mutate("logs:delete", { id: log.id }), "Log excluído.");
  },
  clearLogs: () => {
    if (window.confirm("Excluir todos os logs não salvos?")) void run(() => mutate("logs:clear"), "Logs limpos.");
  },
  exportLog: (log: SessionLog) => run(() => invoke("logs:export", { id: log.id }), "Log exportado."),

  closeTerminal: (id: string) => run(() => closeTerminal(id)),
  backToLibrary: showLibrary,
  refresh: () => run(() => refreshState()),
};
