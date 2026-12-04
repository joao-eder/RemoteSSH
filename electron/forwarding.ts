import net from "node:net";
import type { Duplex } from "node:stream";
import type { ClientChannel } from "ssh2";
import type { Forwarding, OperationResult } from "../shared/types";
import type { ActiveSsh, SshConnector } from "./ssh";
import type { AppStore } from "./store";

type Running = {
  forwarding: Forwarding;
  ssh: ActiveSsh;
  server?: net.Server;
  sockets: Set<Duplex>;
  tcpListener?: (info: unknown, accept: () => ClientChannel, reject: () => void) => void;
};

function pipe(channel: Duplex, socket: Duplex, sockets: Set<Duplex>): void {
  sockets.add(channel);
  sockets.add(socket);
  const cleanup = () => {
    sockets.delete(channel);
    sockets.delete(socket);
    channel.destroy();
    socket.destroy();
  };
  channel.once("close", cleanup);
  socket.once("close", cleanup);
  channel.once("error", cleanup);
  socket.once("error", cleanup);
  channel.pipe(socket);
  socket.pipe(channel);
}

class Socks5Connection {
  private buffer = Buffer.alloc(0);
  private negotiated = false;
  private connected = false;

  constructor(
    private readonly socket: net.Socket,
    private readonly connect: (hostname: string, port: number, initial: Buffer) => void,
  ) {}

  push(data: Buffer): void {
    if (this.connected) return;
    this.buffer = Buffer.concat([this.buffer, data]);
    if (this.buffer.length > 65536) {
      this.socket.destroy();
      return;
    }
    try {
      if (!this.negotiated) this.readGreeting();
      if (this.negotiated && !this.connected) this.readRequest();
    } catch {
      this.reply(1);
      this.socket.end();
    }
  }

  private readGreeting(): void {
    if (this.buffer.length < 2) return;
    if (this.buffer[0] !== 5) throw new Error("SOCKS version");
    const count = this.buffer[1];
    if (this.buffer.length < 2 + count) return;
    const methods = this.buffer.subarray(2, 2 + count);
    this.buffer = this.buffer.subarray(2 + count);
    if (!methods.includes(0)) {
      this.socket.end(Buffer.from([5, 0xff]));
      return;
    }
    this.socket.write(Buffer.from([5, 0]));
    this.negotiated = true;
  }

  private readRequest(): void {
    if (this.buffer.length < 5 || this.buffer[0] !== 5 || this.buffer[2] !== 0) throw new Error("SOCKS request");
    if (this.buffer[1] !== 1) {
      this.reply(7); // Command not supported: no fake UDP/associate or BIND support.
      this.socket.end();
      return;
    }
    const addressType = this.buffer[3];
    let offset = 4;
    let hostname: string;
    if (addressType === 1) {
      if (this.buffer.length < offset + 6) return;
      hostname = [...this.buffer.subarray(offset, offset + 4)].join(".");
      offset += 4;
    } else if (addressType === 4) {
      if (this.buffer.length < offset + 18) return;
      const parts: string[] = [];
      for (let index = 0; index < 16; index += 2) parts.push(this.buffer.readUInt16BE(offset + index).toString(16));
      hostname = parts.join(":");
      offset += 16;
    } else if (addressType === 3) {
      const length = this.buffer[offset];
      if (this.buffer.length < offset + 1 + length + 2) return;
      hostname = this.buffer.subarray(offset + 1, offset + 1 + length).toString("utf8");
      offset += 1 + length;
    } else {
      this.reply(8);
      this.socket.end();
      return;
    }
    const port = this.buffer.readUInt16BE(offset);
    if (!hostname || port === 0) throw new Error("SOCKS destination");
    const initial = this.buffer.subarray(offset + 2);
    this.buffer = Buffer.alloc(0);
    this.connected = true;
    this.connect(hostname, port, initial);
  }

  reply(code: number): void {
    if (!this.socket.destroyed) this.socket.write(Buffer.from([5, code, 0, 1, 0, 0, 0, 0, 0, 0]));
  }
}

export class ForwardingManager {
  private running = new Map<string, Running>();
  private starting = new Map<string, Promise<void>>();

  constructor(
    private readonly store: AppStore,
    private readonly connector: SshConnector,
    private readonly emitStatus: (event: { id: string; active: boolean; message?: string }) => void,
  ) {}

  status(): string[] {
    return [...this.running.keys()];
  }

  async start(forwardingId: string): Promise<OperationResult> {
    if (this.running.has(forwardingId)) return { ok: true };
    const existing = this.starting.get(forwardingId);
    if (existing) return existing.then(() => ({ ok: true }));
    const task = this.startInternal(forwardingId).finally(() => this.starting.delete(forwardingId));
    this.starting.set(forwardingId, task);
    try {
      await task;
      this.emitStatus({ id: forwardingId, active: true });
      return { ok: true };
    } catch (error) {
      this.emitStatus({ id: forwardingId, active: false, message: error instanceof Error ? error.message : "Falha ao iniciar forwarding." });
      throw error;
    }
  }

  private async startInternal(forwardingId: string): Promise<void> {
    const forwarding = this.store.get().forwardings.find((item) => item.id === forwardingId);
    if (!forwarding) throw new Error("Encaminhamento não encontrado.");
    const abort = new AbortController();
    const ssh = await this.connector.connect(forwarding.hostId, abort.signal);
    const running: Running = { forwarding, ssh, sockets: new Set() };
    try {
      if (forwarding.type === "local") await this.startLocal(running);
      else if (forwarding.type === "dynamic") await this.startDynamic(running);
      else await this.startRemote(running);
      this.running.set(forwardingId, running);
      ssh.client.on("error", (error) => {
        this.emitStatus({ id: forwardingId, active: false, message: error.message });
      });
      ssh.client.once("close", () => {
        if (this.running.get(forwardingId) === running) {
          this.running.delete(forwardingId);
          running.server?.close();
          for (const socket of running.sockets) socket.destroy();
          this.emitStatus({ id: forwardingId, active: false, message: "Conexão SSH encerrada." });
        }
      });
    } catch (error) {
      running.server?.close();
      for (const socket of running.sockets) socket.destroy();
      ssh.close();
      throw error;
    }
  }

  private listen(running: Running): Promise<void> {
    const server = running.server as net.Server;
    return new Promise<void>((resolve, reject) => {
      const failed = (error: Error) => reject(error);
      server.once("error", failed);
      server.listen(running.forwarding.bindPort, running.forwarding.bindAddress, () => {
        server.removeListener("error", failed);
        server.on("error", (error) => console.error(`Erro no forwarding ${running.forwarding.id}:`, error.message));
        resolve();
      });
    });
  }

  private async startLocal(running: Running): Promise<void> {
    const { forwarding, ssh, sockets } = running;
    running.server = net.createServer((socket) => {
      sockets.add(socket);
      socket.once("close", () => sockets.delete(socket));
      ssh.client.forwardOut(socket.remoteAddress ?? "127.0.0.1", socket.remotePort ?? 0,
        forwarding.targetAddress, forwarding.targetPort, (error, channel) => {
          if (error) {
            socket.destroy();
            return;
          }
          pipe(channel, socket, sockets);
        });
    });
    await this.listen(running);
  }

  private async startDynamic(running: Running): Promise<void> {
    const { ssh, sockets } = running;
    running.server = net.createServer((socket) => {
      sockets.add(socket);
      socket.once("close", () => sockets.delete(socket));
      const socks = new Socks5Connection(socket, (hostname, port, initial) => {
        ssh.client.forwardOut("127.0.0.1", 0, hostname, port, (error, channel) => {
          if (error) {
            socks.reply(5);
            socket.end();
            return;
          }
          socks.reply(0);
          if (initial.length) channel.write(initial);
          pipe(channel, socket, sockets);
        });
      });
      socket.on("data", (data: Buffer) => socks.push(data));
      socket.on("error", () => socket.destroy());
    });
    await this.listen(running);
  }

  private async startRemote(running: Running): Promise<void> {
    const { forwarding, ssh, sockets } = running;
    const listener = (_info: unknown, accept: () => ClientChannel, reject: () => void) => {
      try {
        const channel = accept();
        const socket = net.createConnection({ host: forwarding.targetAddress, port: forwarding.targetPort });
        pipe(channel, socket, sockets);
      } catch {
        reject();
      }
    };
    running.tcpListener = listener;
    // ssh2 emits this event for forwarded-tcpip requests created by forwardIn().
    ssh.client.on("tcp connection", listener);
    await new Promise<void>((resolve, reject) => {
      ssh.client.forwardIn(forwarding.bindAddress, forwarding.bindPort, (error) => error ? reject(error) : resolve());
    });
  }

  async stop(forwardingId: string): Promise<OperationResult> {
    const running = this.running.get(forwardingId);
    if (!running) return { ok: true };
    this.running.delete(forwardingId);
    if (running.tcpListener) running.ssh.client.removeListener("tcp connection", running.tcpListener);
    if (running.forwarding.type === "remote") {
      // unforwardIn never answers when the SSH connection is already gone;
      // give up after a short deadline so stop() cannot hang the caller or the quit.
      await new Promise<void>((resolve) => {
        const timer = setTimeout(resolve, 3_000);
        timer.unref();
        running.ssh.client.unforwardIn(running.forwarding.bindAddress, running.forwarding.bindPort, () => {
          clearTimeout(timer);
          resolve();
        });
      });
    }
    // Destroy the open sockets BEFORE waiting for close(): server.close()'s
    // callback only fires once every existing connection ends, so keep-alive
    // clients (e.g. a browser using the SOCKS proxy) would hang stop(),
    // forwardings:delete and the before-quit cleanup forever.
    for (const socket of running.sockets) socket.destroy();
    running.sockets.clear();
    if (running.server) {
      const server = running.server;
      // available on newer Node; the tracked sockets above already cover older ones
      (server as net.Server & { closeAllConnections?: () => void }).closeAllConnections?.();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
    running.ssh.close();
    this.emitStatus({ id: forwardingId, active: false });
    return { ok: true };
  }

  async closeAll(): Promise<void> {
    await Promise.allSettled([...this.running.keys()].map((key) => this.stop(key)));
  }
}
