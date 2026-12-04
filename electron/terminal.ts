import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import net from "node:net";
import os from "node:os";
import type { IPty } from "node-pty";
import type { Client, ClientChannel } from "ssh2";
import type {
  SessionLog,
  TerminalDataEvent,
  TerminalInfo,
  TerminalKind,
  TerminalOpenInput,
  TerminalStatusEvent,
} from "../shared/types";
import type { ActiveSsh, SshConnector } from "./ssh";
import type { AppStore } from "./store";
import type { Host } from "../shared/types";
import { errorMessage, id, now, requiredString } from "./utils";

type Events = {
  data: (event: TerminalDataEvent) => void;
  status: (event: TerminalStatusEvent) => void;
};
type Session = {
  info: TerminalInfo;
  abort: AbortController;
  logId?: string;
  closed: boolean;
  ssh?: ActiveSsh;
  write: (data: string) => void | Promise<void>;
  resize: (cols: number, rows: number) => void;
  disconnect: () => void | Promise<void>;
};
type CloseListener = (sessionId: string) => Promise<void>;

function environment(): Record<string, string> {
  return Object.fromEntries(Object.entries(process.env).filter((entry): entry is [string, string] => typeof entry[1] === "string"));
}

function shellCommand(): string {
  return process.env.SHELL?.trim() || "/bin/bash";
}

/** Parses a quick-connect target ("user@host:port", "host:port", "user@[ipv6]:port"). */
function ephemeralHost(target: string, kind: TerminalKind): Host {
  const match = /^(?:([^@\s]+)@)?(\[[^\]]+\]|[^:\s]+)(?::(\d{1,5}))?$/.exec(target.trim());
  if (!match || !match[2]) throw new Error("Destino inválido; use o formato usuário@host:porta.");
  const port = match[3] ? Number(match[3]) : kind === "telnet" ? 23 : 22;
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("Porta do destino inválida.");
  const timestamp = now();
  return {
    id: id(),
    label: target.trim(),
    address: match[2],
    port,
    protocol: kind === "telnet" ? "telnet" : "ssh",
    username: match[1] ?? "",
    tags: [],
    createdAt: timestamp,
    updatedAt: timestamp,
  };
}

function validateSize(cols: number, rows: number): void {
  if (!Number.isInteger(cols) || !Number.isInteger(rows) || cols < 2 || rows < 2 || cols > 1000 || rows > 1000) {
    throw new Error("Dimensões do terminal inválidas.");
  }
}

/** Validated serial configuration, ready for the serialport constructor. */
type SerialOpenConfig = {
  path: string;
  baudRate: number;
  dataBits: 5 | 6 | 7 | 8;
  parity: "none" | "even" | "odd";
  stopBits: 1 | 2;
  rtscts: boolean;
  xon: boolean;
  xoff: boolean;
};

/** Validates the serial input and maps flow control to the serialport option names. */
function serialPortOptions(input: TerminalOpenInput["serial"] & object): SerialOpenConfig {
  const path = requiredString(input.path, "Porta serial", 256);
  const baudRate = input.baudRate;
  if (!Number.isInteger(baudRate) || baudRate < 300 || baudRate > 12_000_000) throw new Error("Baud rate inválido.");
  const dataBits = input.dataBits ?? 8;
  if (![5, 6, 7, 8].includes(dataBits)) throw new Error("Data bits inválido; use 5, 6, 7 ou 8.");
  const parity = input.parity ?? "none";
  if (parity !== "none" && parity !== "even" && parity !== "odd") throw new Error("Paridade inválida; use none, even ou odd.");
  const stopBits = input.stopBits ?? 1;
  if (stopBits !== 1 && stopBits !== 2) throw new Error("Stop bits inválido; use 1 ou 2.");
  const flowControl = input.flowControl ?? "none";
  if (flowControl !== "none" && flowControl !== "hardware" && flowControl !== "software") {
    throw new Error("Flow control inválido; use none, hardware ou software.");
  }
  return {
    path, baudRate, dataBits, parity, stopBits,
    rtscts: flowControl === "hardware",
    xon: flowControl === "software",
    xoff: flowControl === "software",
  };
}

/** Real serial ports offered in the Serial form (empty when the native module is unavailable). */
async function listSerialPorts(): Promise<string[]> {
  let serialport: typeof import("serialport");
  try {
    serialport = require("serialport") as typeof import("serialport");
  } catch {
    return [];
  }
  const ports = await serialport.SerialPort.list();
  return ports.map((port) => port.path).sort();
}

/** Minimal Telnet option negotiation; terminal bytes are separated from IAC commands. */
class TelnetFilter {
  private pending = Buffer.alloc(0);
  constructor(private readonly socket: net.Socket, private readonly output: (text: string) => void) {}

  push(chunk: Buffer): void {
    this.pending = Buffer.concat([this.pending, chunk]);
    let plain: Buffer[] = [];
    let cursor = 0;
    while (cursor < this.pending.length) {
      const iac = this.pending.indexOf(255, cursor);
      if (iac < 0) {
        plain.push(this.pending.subarray(cursor));
        cursor = this.pending.length;
        break;
      }
      plain.push(this.pending.subarray(cursor, iac));
      if (iac + 1 >= this.pending.length) {
        cursor = iac;
        break;
      }
      const command = this.pending[iac + 1];
      if (command === 255) {
        plain.push(Buffer.from([255]));
        cursor = iac + 2;
        continue;
      }
      if (command === 250) {
        let end = iac + 2;
        while (end + 1 < this.pending.length && !(this.pending[end] === 255 && this.pending[end + 1] === 240)) end += 1;
        if (end + 1 >= this.pending.length) {
          cursor = iac;
          break;
        }
        cursor = end + 2;
        continue;
      }
      if ([251, 252, 253, 254].includes(command)) {
        if (iac + 2 >= this.pending.length) {
          cursor = iac;
          break;
        }
        const option = this.pending[iac + 2];
        if (command === 251 || command === 252) this.socket.write(Buffer.from([255, 254, option]));
        else if (command === 253) this.socket.write(Buffer.from([255, 252, option]));
        cursor = iac + 3;
        continue;
      }
      cursor = iac + 2;
    }
    this.pending = this.pending.subarray(cursor);
    if (plain.length) this.output(Buffer.concat(plain).toString("utf8"));
  }
}

export class TerminalManager {
  private sessions = new Map<string, Session>();
  private closeListener?: CloseListener;

  constructor(
    private readonly store: AppStore,
    private readonly connector: SshConnector,
    private readonly events: Events,
  ) {}

  onClose(listener: CloseListener): void {
    this.closeListener = listener;
  }

  async open(input: TerminalOpenInput): Promise<TerminalInfo> {
    if (!input || typeof input !== "object") throw new Error("Entrada de terminal inválida.");
    if (!["ssh", "local", "telnet", "serial"].includes(input.kind)) throw new Error("Tipo de terminal inválido.");
    const kind: TerminalKind = input.kind;
    const sessionId = id();
    const savedHost = input.hostId ? this.store.get().hosts.find((item) => item.id === input.hostId) : undefined;
    if (input.hostId && !savedHost) throw new Error("Host não encontrado.");
    let host = savedHost;
    if (!host && input.target && (kind === "ssh" || kind === "telnet")) host = ephemeralHost(input.target, kind);
    if (kind === "ssh" || kind === "telnet") {
      if (!host) throw new Error(kind === "ssh"
        ? "SSH exige um host salvo ou um destino no formato usuário@host:porta."
        : "Telnet exige um host salvo ou um destino no formato host:porta.");
      if (kind === "ssh" && host.protocol !== "ssh") throw new Error("O host selecionado não é SSH.");
    }
    const title = host?.label ?? (kind === "local" ? "Terminal local" : kind === "serial" ? input.serial?.path : input.target) ?? kind;
    const info: TerminalInfo = { id: sessionId, kind, title, status: "connecting", hostId: savedHost?.id };
    const session: Session = {
      info,
      abort: new AbortController(),
      closed: false,
      write: () => { throw new Error("Terminal ainda não está conectado."); },
      resize: () => undefined,
      disconnect: () => undefined,
    };
    this.sessions.set(sessionId, session);
    if (this.store.get().settings.logSessions) {
      const log: SessionLog = {
        id: id(), hostId: savedHost?.id, hostLabel: title,
        hostDetails: host ? `${host.username}@${host.address}:${host.port}/${host.protocol}` : kind,
        startedAt: now(), saved: false, content: "",
      };
      await this.store.update((state) => { state.logs.push(log); });
      session.logId = log.id;
    }
    this.events.status({ sessionId, status: "connecting" });
    void this.start(session, input, host).catch((error: unknown) => this.fail(session, error));
    return { ...info };
  }

  private async start(session: Session, input: TerminalOpenInput, host?: Host): Promise<void> {
    if (input.kind === "ssh") {
      if (!host) throw new Error("Host não encontrado.");
      await this.startSsh(session, host);
    } else if (input.kind === "local") {
      await this.startLocal(session);
    } else if (input.kind === "telnet") {
      if (!host) throw new Error("Host não encontrado.");
      await this.startTelnet(session, host);
    } else {
      await this.startSerial(session, input);
    }
  }

  private connected(session: Session, message?: string): void {
    if (session.closed) return;
    session.info.status = "connected";
    this.events.status({ sessionId: session.info.id, status: "connected", message });
  }

  private data(session: Session, data: string): void {
    if (session.closed || !data) return;
    this.events.data({ sessionId: session.info.id, data });
    if (session.logId) this.store.appendLog(session.logId, data);
  }

  private async startSsh(session: Session, host: Host): Promise<void> {
    const active = await this.connector.connect(host, session.abort.signal);
    if (session.closed) {
      active.close();
      return;
    }
    session.ssh = active;
    // closes the client (and the jump chain) even if opening the shell channel
    // fails below — finish() runs this default before the full version is set
    session.disconnect = () => { active.close(); };
    active.onError((error) => { void this.fail(session, error); });
    active.client.on("close", () => { void this.finish(session); });
    const stream = await new Promise<ClientChannel>((resolve, reject) => {
      active.client.shell({ term: "xterm-256color", cols: 80, rows: 24 }, (error, channel) => {
        if (error) reject(error);
        else resolve(channel);
      });
    });
    if (session.closed) {
      stream.end();
      active.close();
      return;
    }
    stream.on("data", (data: Buffer) => this.data(session, data.toString("utf8")));
    stream.stderr.on("data", (data: Buffer) => this.data(session, data.toString("utf8")));
    stream.on("close", () => { void this.finish(session); });
    const backspace = active.host.backspace ?? "default";
    session.write = (data) => {
      let payload = data;
      if (backspace === "ctrl-h") payload = payload.replace(/\x7f/g, "\x08");
      else if (backspace === "delete") payload = payload.replace(/\x08/g, "\x7f");
      stream.write(payload);
    };
    session.resize = (cols, rows) => stream.setWindow(rows, cols, 0, 0);
    session.disconnect = () => { stream.end(); active.close(); };
    this.connected(session);
    const snippetId = active.host.startupSnippetId;
    const snippet = snippetId ? this.store.get().snippets.find((item) => item.id === snippetId) : undefined;
    if (snippet) stream.write(`${snippet.command}\n`);
  }

  private async startLocal(session: Session): Promise<void> {
    const shell = shellCommand();
    let pty: IPty | undefined;
    try {
      const nodePty = require("node-pty") as typeof import("node-pty");
      pty = nodePty.spawn(shell, [], {
        name: "xterm-256color", cols: 80, rows: 24, cwd: os.homedir(), env: environment(),
      });
    } catch {
      pty = undefined;
    }
    if (session.closed) {
      pty?.kill();
      return;
    }
    if (pty) {
      pty.onData((data) => this.data(session, data));
      pty.onExit(() => { void this.finish(session); });
      session.write = (data) => pty.write(data);
      session.resize = (cols, rows) => pty.resize(cols, rows);
      session.disconnect = () => pty.kill();
      this.connected(session);
      return;
    }

    // Explicit non-PTY fallback: no TTY allocation is claimed.
    const child: ChildProcessWithoutNullStreams = spawn(shell, ["-i"], {
      cwd: os.homedir(), env: environment(), stdio: "pipe",
    });
    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");
    child.stdout.on("data", (data: string) => this.data(session, data));
    child.stderr.on("data", (data: string) => this.data(session, data));
    child.on("error", (error) => this.fail(session, error));
    child.on("close", () => { void this.finish(session); });
    session.write = (data) => { child.stdin.write(data); };
    session.resize = () => undefined;
    session.disconnect = () => { child.kill("SIGTERM"); };
    this.connected(session, "node-pty indisponível: shell local via spawn, sem PTY e sem redimensionamento.");
  }

  private startTelnet(session: Session, host: Host): Promise<void> {
    const address = host.address;
    // Telnet sessions use the host's dedicated Telnet port ("Add Telnet"), falling back to the main port
    const port = host.telnetPort ?? host.port;
    const socket = new net.Socket();
    socket.setKeepAlive(true, 30_000);
    const filter = new TelnetFilter(socket, (text) => this.data(session, text));
    socket.on("data", (data: Buffer) => filter.push(data));
    socket.on("error", (error) => this.fail(session, error));
    socket.on("close", () => { void this.finish(session); });
    session.write = (data) => { socket.write(data); };
    session.disconnect = () => { socket.destroy(); };
    return new Promise<void>((resolve, reject) => {
      socket.once("error", reject);
      socket.connect(port, address, () => {
        socket.removeListener("error", reject);
        if (session.closed) socket.destroy();
        else this.connected(session);
        resolve();
      });
    });
  }

  private async startSerial(session: Session, input: TerminalOpenInput): Promise<void> {
    if (!input.serial) throw new Error("Configuração serial ausente.");
    let SerialPortClass: typeof import("serialport").SerialPort;
    try {
      ({ SerialPort: SerialPortClass } = require("serialport") as typeof import("serialport"));
    } catch (error) {
      throw new Error(`SerialPort nativo indisponível; faça o rebuild para Electron. ${errorMessage(error)}`);
    }
    const options = serialPortOptions(input.serial);
    const serial = new SerialPortClass({ ...options, autoOpen: false });
    serial.on("data", (data: Buffer) => this.data(session, data.toString("utf8")));
    serial.on("error", (error) => this.fail(session, error));
    serial.on("close", () => { void this.finish(session); });
    await new Promise<void>((resolve, reject) => serial.open((error) => error ? reject(error) : resolve()));
    if (session.closed) {
      serial.close();
      return;
    }
    session.write = (data) => new Promise<void>((resolve, reject) => {
      serial.write(data, (error) => {
        if (error) reject(error);
        else serial.drain((drainError) => drainError ? reject(drainError) : resolve());
      });
    });
    session.disconnect = () => new Promise<void>((resolve) => {
      if (!serial.isOpen) resolve();
      else serial.close(() => resolve());
    });
    this.connected(session);
  }

  async write(input: unknown): Promise<void> {
    const { sessionId, data } = input as { sessionId?: string; data?: unknown };
    const session = this.session(sessionId);
    if (typeof data !== "string") throw new Error("Dados do terminal devem ser texto.");
    if (session.info.status !== "connected") throw new Error("Terminal não está conectado.");
    await session.write(data);
  }

  resize(input: unknown): void {
    const { sessionId, cols, rows } = input as { sessionId?: string; cols?: number; rows?: number };
    const session = this.session(sessionId);
    if (typeof cols !== "number" || typeof rows !== "number") throw new Error("Dimensões ausentes.");
    validateSize(cols, rows);
    session.resize(cols, rows);
  }

  async close(sessionId: unknown): Promise<void> {
    const session = this.session(sessionId);
    await this.finish(session);
  }

  private session(sessionId: unknown): Session {
    const session = this.sessions.get(requiredString(sessionId, "ID da sessão", 128));
    if (!session) throw new Error("Sessão de terminal não encontrada ou já fechada.");
    return session;
  }

  /** Real serial ports offered in the Serial form. */
  listSerialPorts(): Promise<string[]> {
    return listSerialPorts();
  }

  getSshClient(sessionId: string): Client {
    const session = this.session(sessionId);
    if (session.info.status !== "connected" || !session.ssh) throw new Error("A sessão não é um terminal SSH conectado.");
    return session.ssh.client;
  }

  private async fail(session: Session, error: unknown): Promise<void> {
    if (session.closed) return;
    const message = errorMessage(error);
    session.info.status = "error";
    this.events.status({ sessionId: session.info.id, status: "error", message });
    await this.finish(session, "error", message);
  }

  private async finish(session: Session, status: "closed" | "error" = "closed", message?: string): Promise<void> {
    if (session.closed) return;
    session.closed = true;
    session.abort.abort();
    try { await session.disconnect(); } catch { /* best-effort cleanup */ }
    this.sessions.delete(session.info.id);
    session.info.status = status;
    this.events.status({ sessionId: session.info.id, status, message });
    await this.closeListener?.(session.info.id).catch(() => undefined);
    if (session.logId) {
      await this.store.flushLogs();
      const logId = session.logId;
      await this.store.update((state) => {
        const log = state.logs.find((item) => item.id === logId);
        if (log && !log.endedAt) log.endedAt = now();
      }).catch((error) => console.error("Falha ao encerrar log:", errorMessage(error)));
    }
  }

  async closeAll(): Promise<void> {
    await Promise.allSettled([...this.sessions.values()].map((session) => this.finish(session)));
  }
}
