/**
 * Every button in the UI ends up calling one of these functions.
 * They are the only place the interface talks to the Electron backend.
 */
import type { AppMenuAction } from "./components/TitleBar";
import { toast } from "./components/Toast";
import { getAppState, mutate, refreshState } from "./data/appStore";
import { closeSftp as resetSftp, closeTerminal, discardSerialSetup, openSerialSetup, openTerminal, showHosts, showSettings, showSftp } from "./data/terminalStore";
import { openModal } from "./data/uiStore";
import { invoke, onEvent } from "./platform";
import { normalizeQuickConnect } from "./utils/host";
import type { Credential, Forwarding, Group, Host, KnownHost, SessionLog, SerialOpenOptions, Snippet, TerminalOpenInput } from "../../shared/types";

async function run(action: () => unknown | Promise<unknown>, success?: string) {
  try {
    await action();
    if (success) toast(success);
  } catch (error) {
    toast(error instanceof Error ? error.message : "Não foi possível concluir a operação.", true);
  }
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

/** Input of the Host Details panel / host forms. Passwords go through `savePassword`. */
export type HostSaveInput = Partial<Omit<Host, "id" | "createdAt" | "updatedAt">> & {
  id?: string;
};

export const actions = {
  appMenu: (action: AppMenuAction) => {
    if (action === "settings") showSettings();
    else if (action === "help" || action === "about") openModal({ type: "about" });
    else if (action === "exit") void run(() => invoke("window:close"));
    else if (["copy", "cut", "paste", "select-all"].includes(action)) void run(() => invoke(`edit:${action}`));
    else if (["reload", "toggle-fullscreen", "zoom-in", "zoom-out", "reset-zoom"].includes(action)) void run(() => invoke(`view:${action}`));
    else if (action === "minimize" || action === "maximize") void run(() => invoke(`window:${action}`));
  },

  // Hosts file (local CSV — there are no accounts or cloud vaults).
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
  closeTab: (id: string) => {
    if (id.startsWith("serial-setup-")) discardSerialSetup();
    else void run(() => closeTerminal(id));
  },
  notifications: () => { showHosts(); window.location.hash = "logs"; },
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

  createGroup: (name: string) =>
    run(async () => {
      const group = await mutate<Group>("groups:upsert", { name });
      toast(`Grupo “${group.name}” criado.`);
    }),

  openLocalTerminal: () => startTerminal({ kind: "local" }, "Local Terminal"),
  openSerial: () => openSerialSetup(),
  /** Real serial ports of the machine (requires permission to access the device). */
  listSerialPorts: async (): Promise<string[]> => {
    try {
      return await invoke<string[]>("serial:ports");
    } catch {
      return [];
    }
  },
  connectSerial: (settings: SerialOpenOptions) =>
    run(async () => {
      await openTerminal({ kind: "serial", serial: settings }, settings.path);
    }),

  /** Creates/updates a host. Throws so callers (Host Details panel) can show the error inline.
   * The password is handled separately by `savePassword` (committed on blur/Enter/Connect/close). */
  saveHost: async (input: HostSaveInput): Promise<Host> => {
    return mutate<Host>("hosts:upsert", input);
  },

  /** Stores or removes the host password in the OS keychain. Called on Connect,
   * blur, Enter or when the panel closes — never on every keystroke. An empty
   * string removes the saved password. The value never comes back to the UI:
   * the panel only knows whether a password exists (password credential linked). */
  savePassword: (host: Host, password: string) =>
    run(async () => {
      const existing = host.credentialId ? getAppState().credentials.find((c) => c.id === host.credentialId) : undefined;
      if (!password) {
        if (existing?.type !== "password") return;
        await mutate("credentials:delete", { id: existing.id });
        await mutate("hosts:upsert", { id: host.id, credentialId: undefined });
        return;
      }
      const credential = await mutate<Credential>("credentials:upsert", {
        id: existing?.type === "password" ? existing.id : undefined,
        type: "password",
        label: `${host.label || host.address} — senha`,
        username: host.username || existing?.username,
        password,
      });
      await mutate("hosts:upsert", { id: host.id, credentialId: credential.id });
    }),

  duplicateHost: (host: Host) =>
    run(async () => {
      const { id: _id, createdAt: _createdAt, updatedAt: _updatedAt, ...source } = host;
      await mutate("hosts:upsert", { ...source, label: `${host.label} (cópia)` });
      toast("Host duplicado.");
    }),

  deleteHost: (host: Host) => {
    if (confirmDelete(host.label)) void run(() => mutate("hosts:delete", { id: host.id }), "Host excluído.");
  },

  /** Adds or removes the host's optional Telnet port (host-card context menu). */
  setTelnetPort: (host: Host, port?: number) =>
    run(async () => {
      await mutate("hosts:upsert", { id: host.id, telnetPort: port });
      toast(port ? `Telnet habilitado na porta ${port}.` : "Telnet removido.");
    }),

  connectHost: (host: Host) => {
    if (!host.address) {
      toast("Configure o endereço deste host antes de conectar.", true);
      return;
    }
    void startTerminal({ kind: host.protocol === "telnet" ? "telnet" : "ssh", hostId: host.id }, host.label);
  },

  // Keychain
  newKey: () => openModal({ type: "credential" }),
  importKey: () => openModal({ type: "credential" }),
  generateKey: () => openModal({ type: "credential", generate: true }),
  deleteCredential: (credential: Credential) => {
    if (confirmDelete(credential.label)) void run(() => mutate("credentials:delete", { id: credential.id }), "Credencial excluída.");
  },
  newCertificate: () => toast("Certificados SSH podem ser adicionados como chaves no formato OpenSSH."),
  windowsHello: () => toast("As credenciais são protegidas pelo Secret Service/GNOME Keyring do Linux."),
  fido2: () => toast("Chaves FIDO2 exigem suporte do agente SSH do sistema."),

  // Port forwarding
  newForwarding: (type: Forwarding["type"] = "local") => openModal({ type: "forwarding", forwardingType: type }),
  editForwarding: (forwarding: Forwarding) => openModal({ type: "forwarding", forwarding }),
  deleteForwarding: (forwarding: Forwarding) => {
    if (confirmDelete(forwarding.label)) void run(() => mutate("forwardings:delete", { id: forwarding.id }), "Encaminhamento excluído.");
  },
  toggleForwarding: (forwarding: Forwarding, active: boolean) =>
    run(() => invoke(active ? "forwardings:stop" : "forwardings:start", { id: forwarding.id }), active ? "Encaminhamento parado." : "Encaminhamento iniciado."),

  // Snippets
  newSnippet: () => openModal({ type: "snippet" }),
  editSnippet: (snippet: Snippet) => openModal({ type: "snippet", snippet }),
  deleteSnippet: (snippet: Snippet) => {
    if (confirmDelete(snippet.label)) void run(() => mutate("snippets:delete", { id: snippet.id }), "Snippet excluído.");
  },
  newSnippetPackage: () => toast("Use tags para organizar pacotes de snippets nesta versão."),
  shellHistory: () => toast("O histórico do shell fica no próprio terminal; use ↑ dentro de uma sessão."),
  runSnippet: (snippet: Snippet) => openModal({ type: "snippet-run", snippet }),
  /** Sends the snippet to an open terminal once it is connected. */
  runSnippetInSession: (snippet: Snippet, sessionId: string, initiallyConnected: boolean) =>
    run(async () => {
      const command = snippet.command.endsWith("\n") ? snippet.command : `${snippet.command}\r`;
      await writeWhenConnected(sessionId, initiallyConnected, command);
      toast(`Snippet “${snippet.label}” enviado.`);
    }),
  runSnippetOnHosts: (snippet: Snippet, hosts: Host[]) =>
    run(async () => {
      for (const host of hosts) {
        const terminal = await openTerminal({ kind: "ssh", hostId: host.id }, host.label);
        const command = snippet.command.endsWith("\n") ? snippet.command : `${snippet.command}\r`;
        await writeWhenConnected(terminal.id, terminal.status === "connected", command);
      }
    }, `${hosts.length} sessão(ões) aberta(s).`),

  // Known hosts
  importKnownHosts: () => run(() => mutate("knownHosts:import"), "Known hosts importados."),
  openKnownHost: (knownHost: KnownHost) => openModal({ type: "known-host", knownHost }),
  deleteKnownHost: (knownHost: KnownHost) => {
    if (confirmDelete(knownHost.hostname)) void run(() => mutate("knownHosts:delete", { id: knownHost.id }), "Known host excluído.");
  },

  // Logs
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
  backToHosts: showHosts,
  /** Legacy alias used by Settings/SFTP pages ("back to the hosts tab"). */
  backToLibrary: showHosts,
  refresh: () => run(() => refreshState()),
};

async function startTerminal(input: TerminalOpenInput, title?: string) {
  await run(async () => {
    await openTerminal(input, title);
  });
}
