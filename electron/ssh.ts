import { Client, type ClientChannel, type ConnectConfig } from "ssh2";
import type { Host } from "../shared/types";
import { describeHostKey, HostKeyService } from "./hostKeys";
import type { AppStore, SecretStore } from "./store";

export type ActiveSsh = {
  client: Client;
  host: Host;
  close: () => void;
};

function abortError(): Error {
  return new Error("Conexão cancelada.");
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
    try {
      let socket: ClientChannel | undefined;
      if (host.jumpHostId) {
        jump = await this.connect(host.jumpHostId, signal, nextChain);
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
      const client = await this.openClient(host, config, signal);
      return {
        client,
        host,
        close: () => {
          client.end();
          jump?.close();
        },
      };
    } catch (error) {
      jump?.close();
      throw error;
    }
  }

  private async connectionConfig(host: Host): Promise<ConnectConfig> {
    let username = host.username;
    const config: ConnectConfig = {
      username,
      readyTimeout: 20_000,
      keepaliveInterval: 15_000,
      keepaliveCountMax: 3,
    };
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

  private openClient(host: Host, config: ConnectConfig, signal?: AbortSignal): Promise<Client> {
    return new Promise<Client>((resolve, reject) => {
      const client = new Client();
      let settled = false;
      let verificationError: Error | undefined;
      const cleanup = () => {
        signal?.removeEventListener("abort", aborted);
        client.removeListener("ready", ready);
        client.removeListener("error", failed);
        client.removeListener("close", closedBeforeReady);
      };
      const succeed = () => {
        if (settled) return;
        settled = true;
        cleanup();
        resolve(client);
      };
      const fail = (error: Error) => {
        if (settled) return;
        settled = true;
        cleanup();
        client.end();
        reject(verificationError ?? error);
      };
      const ready = () => succeed();
      const failed = (error: Error) => fail(error);
      const closedBeforeReady = () => fail(verificationError ?? new Error("Conexão SSH fechada antes de ficar pronta."));
      const aborted = () => fail(abortError());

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
      client.once("error", failed);
      client.once("close", closedBeforeReady);
      try {
        client.connect(config);
      } catch (error) {
        fail(error instanceof Error ? error : new Error("Não foi possível iniciar SSH."));
      }
    });
  }
}
