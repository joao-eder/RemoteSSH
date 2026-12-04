import { BrowserWindow, dialog } from "electron";
import path from "node:path";
import { posix } from "node:path";
import type { SFTPWrapper } from "ssh2";
import type { OperationResult, SftpEntry } from "../shared/types";
import type { TerminalManager } from "./terminal";
import { baseName, requiredString } from "./utils";

type SftpSession = { sftp: SFTPWrapper; terminalId: string };
type SessionPath = { sessionId: string; path: string };

function callback<T>(operation: (done: (error: Error | null | undefined, value: T) => void) => void): Promise<T> {
  return new Promise<T>((resolve, reject) => operation((error, value) => error ? reject(error) : resolve(value)));
}

export class SftpManager {
  private sessions = new Map<string, SftpSession>();

  constructor(private readonly terminals: TerminalManager, private readonly getWindow: () => BrowserWindow | undefined) {}

  async open(input: unknown): Promise<{ sessionId: string }> {
    const sessionId = typeof input === "string" ? input : (input as { sessionId?: unknown })?.sessionId;
    const terminalId = requiredString(sessionId, "ID da sessão", 128);
    if (this.sessions.has(terminalId)) return { sessionId: terminalId };
    const client = this.terminals.getSshClient(terminalId);
    const sftp = await new Promise<SFTPWrapper>((resolve, reject) => {
      client.sftp((error, channel) => error ? reject(error) : resolve(channel));
    });
    this.sessions.set(terminalId, { sftp, terminalId });
    return { sessionId: terminalId };
  }

  private session(sessionId: unknown): SftpSession {
    const key = requiredString(sessionId, "ID da sessão SFTP", 128);
    const session = this.sessions.get(key);
    if (!session) throw new Error("Sessão SFTP não encontrada ou já fechada.");
    return session;
  }

  async list(input: SessionPath): Promise<SftpEntry[]> {
    const { sftp } = this.session(input?.sessionId);
    const directory = requiredString(input?.path, "Caminho remoto");
    const entries = await callback<Array<{
      filename: string;
      longname: string;
      attrs: import("ssh2").Stats;
    }>>((done) => sftp.readdir(directory, done));
    return entries.map<SftpEntry>((entry) => ({
      name: entry.filename,
      path: posix.join(directory, entry.filename),
      type: entry.attrs.isSymbolicLink() ? "symlink" : entry.attrs.isDirectory() ? "directory" : entry.attrs.isFile() ? "file" : "other",
      size: entry.attrs.size,
      modifiedAt: entry.attrs.mtime * 1000,
      permissions: entry.attrs.mode & 0o7777,
    })).sort((left, right) => left.type === right.type
      ? left.name.localeCompare(right.name)
      : left.type === "directory" ? -1 : right.type === "directory" ? 1 : 0);
  }

  async mkdir(input: SessionPath): Promise<OperationResult> {
    const { sftp } = this.session(input?.sessionId);
    const remotePath = requiredString(input?.path, "Caminho remoto");
    await callback<void>((done) => sftp.mkdir(remotePath, (error) => done(error, undefined)));
    return { ok: true };
  }

  async remove(input: SessionPath): Promise<OperationResult> {
    const { sftp } = this.session(input?.sessionId);
    const remotePath = requiredString(input?.path, "Caminho remoto");
    const stats = await callback<import("ssh2").Stats>((done) => sftp.lstat(remotePath, done));
    if (stats.isDirectory() && !stats.isSymbolicLink()) {
      await callback<void>((done) => sftp.rmdir(remotePath, (error) => done(error, undefined)));
    } else {
      await callback<void>((done) => sftp.unlink(remotePath, (error) => done(error, undefined)));
    }
    return { ok: true };
  }

  async rename(input: unknown): Promise<OperationResult> {
    const value = input as { sessionId?: string; oldPath?: unknown; newPath?: unknown };
    const { sftp } = this.session(value?.sessionId);
    const oldPath = requiredString(value?.oldPath, "Caminho de origem");
    const newPath = requiredString(value?.newPath, "Caminho de destino");
    await callback<void>((done) => sftp.rename(oldPath, newPath, (error) => done(error, undefined)));
    return { ok: true };
  }

  async upload(input: unknown): Promise<string[] | null> {
    const value = input as { sessionId?: string; remotePath?: unknown };
    const { sftp } = this.session(value?.sessionId);
    const remoteDirectory = requiredString(value?.remotePath, "Diretório remoto de destino");
    const owner = this.getWindow();
    const options = { title: "Enviar arquivos por SFTP", properties: ["openFile", "multiSelections"] as Array<"openFile" | "multiSelections"> };
    const picked = owner ? await dialog.showOpenDialog(owner, options) : await dialog.showOpenDialog(options);
    if (picked.canceled || !picked.filePaths.length) return null;
    const uploaded: string[] = [];
    for (const localPath of picked.filePaths) {
      const remotePath = posix.join(remoteDirectory, path.basename(localPath));
      await callback<void>((done) => sftp.fastPut(localPath, remotePath, (error) => done(error, undefined)));
      uploaded.push(remotePath);
    }
    return uploaded;
  }

  async download(input: unknown): Promise<string | null> {
    const value = input as { sessionId?: string; remotePath?: unknown };
    const { sftp } = this.session(value?.sessionId);
    const remotePath = requiredString(value?.remotePath, "Arquivo remoto");
    const owner = this.getWindow();
    const options = { title: "Baixar arquivo SFTP", defaultPath: baseName(remotePath) };
    const picked = owner ? await dialog.showSaveDialog(owner, options) : await dialog.showSaveDialog(options);
    if (picked.canceled || !picked.filePath) return null;
    await callback<void>((done) => sftp.fastGet(remotePath, picked.filePath as string, (error) => done(error, undefined)));
    return picked.filePath;
  }

  async close(sessionId: unknown): Promise<OperationResult> {
    const key = requiredString(sessionId, "ID da sessão SFTP", 128);
    const session = this.sessions.get(key);
    if (!session) return { ok: true };
    this.sessions.delete(key);
    session.sftp.end();
    return { ok: true };
  }

  async closeByTerminal(terminalId: string): Promise<void> {
    if (this.sessions.has(terminalId)) await this.close(terminalId);
  }

  async closeAll(): Promise<void> {
    await Promise.allSettled([...this.sessions.keys()].map((key) => this.close(key)));
  }
}
