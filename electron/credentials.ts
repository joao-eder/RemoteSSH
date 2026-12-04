import { BrowserWindow, dialog } from "electron";
import { createHash } from "node:crypto";
import path from "node:path";
import { utils as sshUtils } from "ssh2";
import type { Credential, CredentialInput } from "../shared/types";
import type { AppStore, SecretStore } from "./store";
import { assertRecord, errorMessage, id, now, optionalString, readTextFile, requiredString } from "./utils";

export type GenerateCredentialInput = {
  label: string;
  username?: string;
  type: "ssh-ed25519" | "ssh-rsa";
  bits?: number;
  passphrase?: string;
};

function publicMetadata(privateKey: string, passphrase?: string): { publicKey: string; fingerprint: string } {
  const parsed = sshUtils.parseKey(privateKey, passphrase);
  if (parsed instanceof Error) {
    throw new Error(`Chave privada inválida ou senha incorreta: ${parsed.message}`);
  }
  const key = Array.isArray(parsed) ? parsed[0] : parsed;
  if (!key || typeof key.getPublicSSH !== "function") throw new Error("Não foi possível obter a chave pública.");
  const blob = Buffer.from(key.getPublicSSH());
  const typeLength = blob.length >= 4 ? blob.readUInt32BE(0) : 0;
  if (typeLength < 1 || typeLength > 64 || blob.length < 4 + typeLength) throw new Error("Chave pública inválida.");
  const keyType = blob.subarray(4, 4 + typeLength).toString("ascii");
  const fingerprint = `SHA256:${createHash("sha256").update(blob).digest("base64").replace(/=+$/, "")}`;
  return { publicKey: `${keyType} ${blob.toString("base64")}`, fingerprint };
}

async function generatePrivateKey(type: GenerateCredentialInput["type"], bits?: number, passphrase?: string): Promise<string> {
  if (type === "ssh-rsa") {
    const modulusLength = bits ?? 3072;
    if (!Number.isInteger(modulusLength) || modulusLength < 2048 || modulusLength > 16384) {
      throw new Error("RSA exige um tamanho inteiro entre 2048 e 16384 bits.");
    }
  } else if (type !== "ssh-ed25519") {
    throw new Error("Tipo de chave não suportado. Use ssh-ed25519 ou ssh-rsa.");
  } else if (bits !== undefined) {
    throw new Error("Ed25519 tem tamanho fixo; o parâmetro bits só é válido para RSA.");
  }
  const encryption: sshUtils.KeyPairOptions = passphrase ? { passphrase, cipher: "aes256-ctr", rounds: 100 } : {};
  return new Promise<string>((resolve, reject) => {
    const callback = (error: Error | null, pair: { private: string; public: string }) => {
      if (error) reject(error);
      else resolve(pair.private);
    };
    if (type === "ssh-rsa") sshUtils.generateKeyPair("rsa", { bits: bits ?? 3072, ...encryption }, callback);
    else sshUtils.generateKeyPair("ed25519", encryption, callback);
  });
}

export class CredentialService {
  constructor(
    private readonly store: AppStore,
    private readonly secrets: SecretStore,
    private readonly getWindow: () => BrowserWindow | undefined,
  ) {}

  async upsert(input: CredentialInput): Promise<Credential> {
    assertRecord(input, "Credencial");
    const existing = input.id ? this.store.get().credentials.find((item) => item.id === input.id) : undefined;
    if (input.id && !existing) throw new Error("Credencial não encontrada.");
    const type = input.type ?? existing?.type;
    if (type !== "password" && type !== "key") throw new Error("Tipo de credencial inválido.");
    const credentialId = existing?.id ?? id();
    const timestamp = now();
    const label = requiredString(input.label ?? existing?.label, "Nome da credencial", 256);
    const username = optionalString(input.username ?? existing?.username, "Usuário", 256);
    const hasNewPrivateKey = input.privateKey !== undefined;
    if ((!existing || existing.type !== type) && type === "password" && input.password === undefined) {
      throw new Error("Informe uma senha. Ela será cifrada antes de ser persistida.");
    }
    if ((!existing || existing.type !== type) && type === "key" && !hasNewPrivateKey) throw new Error("Informe uma chave privada.");
    if (type === "key" && hasNewPrivateKey && !input.privateKey?.trim()) throw new Error("A chave privada está vazia.");

    let metadata = existing ? { publicKey: existing.publicKey, fingerprint: existing.fingerprint } : {};
    if (type === "key" && hasNewPrivateKey) {
      metadata = publicMetadata(input.privateKey as string, input.passphrase);
    }
    if (type === "password") metadata = {};
    const replaceSecrets = !existing || existing.type !== type;
    const secretInput = type === "password"
      ? { password: input.password }
      : { privateKey: input.privateKey, passphrase: input.passphrase };
    await this.secrets.set(credentialId, secretInput, replaceSecrets);
    try {
      return await this.store.update((state) => {
        const current = state.credentials.find((item) => item.id === credentialId);
        if (input.id && !current) throw new Error("Credencial não encontrada.");
        const credential: Credential = {
          id: credentialId,
          type,
          label,
          username,
          ...metadata,
          hasPassphrase: type === "key" && (input.passphrase !== undefined
            ? input.passphrase.length > 0
            : current?.hasPassphrase ?? false),
          createdAt: current?.createdAt ?? timestamp,
          updatedAt: timestamp,
        };
        if (current) Object.assign(current, credential);
        else state.credentials.push(credential);
        return credential;
      });
    } catch (error) {
      if (!existing) await this.secrets.delete(credentialId).catch(() => undefined);
      throw error;
    }
  }

  async generate(input: GenerateCredentialInput): Promise<Credential> {
    assertRecord(input, "Geração de chave");
    const label = requiredString(input.label, "Nome da credencial", 256);
    const username = optionalString(input.username, "Usuário", 256);
    if (input.passphrase !== undefined && (typeof input.passphrase !== "string" || input.passphrase.length > 4096)) {
      throw new Error("Passphrase inválida ou maior que 4096 caracteres.");
    }
    const passphrase = input.passphrase;
    const privateKey = await generatePrivateKey(input.type, input.bits, passphrase);
    // Validate the actual persisted representation before saving it.
    publicMetadata(privateKey, passphrase);
    return this.upsert({ type: "key", label, username, privateKey, passphrase });
  }

  async importFile(input?: { label?: string; username?: string; passphrase?: string }): Promise<Credential | null> {
    const owner = this.getWindow();
    const options = {
      title: "Importar chave privada",
      properties: ["openFile"] as Array<"openFile">,
      filters: [{ name: "Chaves privadas", extensions: ["pem", "key", "ppk", "openssh", "txt"] }, { name: "Todos os arquivos", extensions: ["*"] }],
    };
    const result = owner ? await dialog.showOpenDialog(owner, options) : await dialog.showOpenDialog(options);
    if (result.canceled || !result.filePaths[0]) return null;
    const filePath = result.filePaths[0];
    const privateKey = await readTextFile(filePath, 5 * 1024 * 1024);
    const passphrase = input?.passphrase;
    const metadata = publicMetadata(privateKey, passphrase);
    if (!metadata.publicKey) throw new Error("Chave pública inválida.");
    return this.upsert({
      type: "key",
      label: input?.label?.trim() || path.basename(filePath),
      username: input?.username,
      privateKey,
      passphrase,
    });
  }

  async delete(credentialId: unknown): Promise<void> {
    const keyId = requiredString(credentialId, "ID da credencial", 128);
    const referenced = this.store.get().hosts.some((host) => host.credentialId === keyId);
    if (referenced) throw new Error("A credencial está em uso por um host. Remova a associação antes de excluí-la.");
    await this.store.update((state) => {
      const index = state.credentials.findIndex((item) => item.id === keyId);
      if (index < 0) throw new Error("Credencial não encontrada.");
      state.credentials.splice(index, 1);
    });
    try {
      await this.secrets.delete(keyId);
    } catch (error) {
      // An orphan encrypted blob is safer than deleting a secret before its public metadata transaction.
      console.error("Não foi possível remover o segredo cifrado órfão:", errorMessage(error));
    }
  }
}
