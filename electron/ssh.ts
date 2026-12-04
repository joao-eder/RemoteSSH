import { Client, type Algorithms, type ClientChannel, type ConnectConfig } from "ssh2";
import type { Host } from "../shared/types";
import { describeHostKey, HostKeyService } from "./hostKeys";
import type { AppStore, SecretStore } from "./store";

export type ActiveSsh = {
  client: Client;
  host: Host;
  close: () => void;
  /** Registers the owner of post-connection errors (disconnect, reset, rekey failure). */
  onError: (callback: (error: Error) => void) => void;
};

/**
 * Explicit algorithm lists for equipment that only speaks legacy SSH
 * (old network gear). Legacy entries come first so they are preferred
 * when the toggle is enabled; modern entries stay available afterwards.
 */
const LEGACY_ALGORITHMS: Algorithms = {
  kex: [
    "diffie-hellman-group14-sha1", "diffie-hellman-group1-sha1",
    "diffie-hellman-group-exchange-sha1",
    "curve25519-sha256", "curve25519-sha256@libssh.org",
    "ecdh-sha2-nistp256", "ecdh-sha2-nistp384", "ecdh-sha2-nistp521",
    "diffie-hellman-group-exchange-sha256", "diffie-hellman-group14-sha256",
  ],
  cipher: [
    "aes128-cbc", "aes192-cbc", "aes256-cbc", "3des-cbc",
    "chacha20-poly1305@openssh.com",
    "aes128-gcm@openssh.com", "aes256-gcm@openssh.com",
    "aes128-ctr", "aes192-ctr", "aes256-ctr",
  ],
  serverHostKey: [
    "ssh-rsa", "ssh-dss",
    "ssh-ed25519", "ecdsa-sha2-nistp256", "ecdsa-sha2-nistp384", "ecdsa-sha2-nistp521",
    "rsa-sha2-512", "rsa-sha2-256",
  ],
  hmac: [
    "hmac-sha1", "hmac-sha1-96", "hmac-md5", "hmac-md5-96",
    "hmac-sha2-256", "hmac-sha2-512",
  ],
};

function abortError(): Error {
  return new Error("Conexão cancelada.");
}

function handshakeError(error: Error): Error {
  if (!/timed out while waiting for handshake/i.test(error.message)) return error;
  return new Error(
    "Tempo esgotado no handshake SSH. Verifique endereço e porta; para equipamentos antigos, ative os algoritmos legados nas configurações do host.",
  );
}

export class SshConnector {
  constructor(
    private readonly store: AppStore,
    private readonly secrets: SecretStore,
    private readonly hostKeys: HostKeyService,
  ) {}

  /** Accepts a persisted host id or an ephemeral Host object (quick connect, never persisted). */
  async connect(hostRef: string | Host, signal?: AbortSignal, chain: Set<string> = new Set()): Promise<ActiveSsh> {
    if (signal?.aborted) throw abortError();
    const host = typeof hostRef === "string"
      ? this.store.get().hosts.find((item) => item.id === hostRef)
      : hostRef;
    if (!host) throw new Error("Host não encontrado.");
    if (host.protocol !== "ssh") throw new Error(`O host ${host.label} não usa SSH.`);
    if (chain.has(host.id)) throw new Error("Ciclo detectado na cadeia de jump hosts.");
    if (chain.size >= 8) throw new Error("A cadeia de jump hosts excede o limite de 8 conexões.");
    const nextChain = new Set(chain).add(host.id);

    let jump: ActiveSsh | undefined;
    let errorHandler: ((error: Error) => void) | undefined;
    try {
      let socket: ClientChannel | undefined;
      if (host.jumpHostId) {
        jump = await this.connect(host.jumpHostId, signal, nextChain);
        jump.onError((error) => errorHandler?.(error));
        socket = await new Promise<ClientChannel>((resolve, reject) => {
          jump?.client.forwardOut("127.0.0.1", 0, host.address, host.port, (error, stream) => {
            if (error) reject(error);
            else resolve(stream);
          });
        });
      }

      const config = await this.connectionConfig(host);
      if (socket) config.sock = socket;
      else {
        config.host = host.address;
        config.port = host.port;
      }
      const client = await this.openClient(host, config, signal, (error) => errorHandler?.(error));
      return {
        client,
        host,
        close: () => {
          client.end();
          jump?.close();
        },
        onError: (callback) => { errorHandler = callback; },
      };
    } catch (error) {
      jump?.close();
      throw error;
    }
  }

  private async connectionConfig(host: Host): Promise<ConnectConfig> {
    let username = host.username;
    // Legacy algorithms are the default (undefined counts as enabled): field
    // equipment rarely negotiates the modern ssh2 defaults. Opt out with false.
    const legacy = host.legacyAlgorithms !== false;
    const config: ConnectConfig = {
      username,
      readyTimeout: legacy ? 30_000 : 20_000,
      keepaliveInterval: 15_000,
      keepaliveCountMax: 3,
    };
    if (legacy) config.algorithms = LEGACY_ALGORITHMS;
    // ssh2 enables OpenSSH agent forwarding for the whole connection via ConnectConfig
    if (host.agentForwarding) config.agentForward = true;
    if (host.credentialId) {
      const credential = this.store.get().credentials.find((item) => item.id === host.credentialId);
      if (!credential) throw new Error("A credencial associada ao host não existe mais.");
      const secret = await this.secrets.get(credential.id);
      username = username || credential.username || "";
      config.username = username;
      if (credential.type === "password") {
        if (secret.password === undefined) throw new Error("A senha cifrada não está disponível no keyring.");
        config.password = secret.password;
      } else {
        if (!secret.privateKey) throw new Error("A chave privada cifrada não está disponível no keyring.");
        config.privateKey = secret.privateKey;
        if (secret.passphrase !== undefined) config.passphrase = secret.passphrase;
      }
    }
    if (!config.username) throw new Error(`Informe um usuário para ${host.label}.`);
    return config;
  }

  private openClient(host: Host, config: ConnectConfig, signal?: AbortSignal, onPostReadyError?: (error: Error) => void): Promise<Client> {
    return new Promise<Client>((resolve, reject) => {
      const client = new Client();
      let settled = false;
      let verificationError: Error | undefined;
      const cleanup = () => {
        signal?.removeEventListener("abort", aborted);
        client.removeListener("ready", ready);
        client.removeListener("close", closedBeforeReady);
        // The "error" listener is intentionally kept registered for the
        // lifetime of the client: removing it lets a later emit("error")
        // (server disconnect, decrypt failure) throw synchronously and
        // crash the main process with an uncaught exception.
      };
      const succeed = () => {
        if (settled) return;
        settled = true;
        cleanup();
        resolve(client);
      };
      const failed = (error: Error) => {
        if (!settled) {
          settled = true;
          cleanup();
          client.end();
          reject(verificationError ?? handshakeError(error));
          return;
        }
        // Post-connection errors belong to the session owner.
        if (onPostReadyError) onPostReadyError(error);
        else console.error(`SSH ${host.address}:${host.port}: ${error.message}`);
      };
      const ready = () => succeed();
      const closedBeforeReady = () => failed(verificationError ?? new Error("Conexão SSH fechada antes de ficar pronta."));
      const aborted = () => failed(abortError());

      config.hostVerifier = (rawKey: Buffer, verify: (valid: boolean) => void) => {
        void (async () => {
          const presented = describeHostKey(host.address, host.port, rawKey);
          const known = this.hostKeys.find(host.address, host.port);
          if (known?.publicKey === presented.publicKey) {
            verify(true);
            return;
          }
          const changed = Boolean(known);
          const trusted = await this.hostKeys.request(presented, changed, signal);
          if (!trusted) {
            throw new Error(changed
              ? "A chave do host mudou e a substituição não foi autorizada. Conexão recusada antes da autenticação."
              : "Chave de host desconhecida rejeitada. Conexão recusada antes da autenticação.");
          }
          // Persist before allowing ssh2 to proceed to user authentication.
          await this.hostKeys.trust(presented);
          verify(true);
        })().catch((error: unknown) => {
          verificationError = error instanceof Error ? error : new Error("Falha na verificação da chave do host.");
          verify(false);
        });
      };

      signal?.addEventListener("abort", aborted, { once: true });
      client.once("ready", ready);
      // "on", never "once": the listener must outlive the handshake.
      client.on("error", failed);
      client.once("close", closedBeforeReady);
      try {
        client.connect(config);
      } catch (error) {
        failed(error instanceof Error ? error : new Error("Não foi possível iniciar SSH."));
      }
    });
  }
}
