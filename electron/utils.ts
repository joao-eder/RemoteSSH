import { randomUUID } from "node:crypto";
import { promises as fs } from "node:fs";
import path from "node:path";

export const now = () => new Date().toISOString();
export const id = () => randomUUID();

export function clone<T>(value: T): T {
  return structuredClone(value);
}

export function errorMessage(error: unknown): string {
  if (error instanceof Error && error.message) return error.message;
  if (typeof error === "string" && error) return error;
  return "Operação não concluída. Erro desconhecido.";
}

export function assertRecord(value: unknown, name = "Entrada"): asserts value is Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error(`${name} inválida: era esperado um objeto.`);
  }
}

export function requiredString(value: unknown, name: string, max = 4096): string {
  if (typeof value !== "string" || !value.trim()) throw new Error(`${name} é obrigatório.`);
  if (value.length > max) throw new Error(`${name} excede ${max} caracteres.`);
  return value.trim();
}

export function optionalString(value: unknown, name: string, max = 4096): string | undefined {
  if (value === undefined || value === null || value === "") return undefined;
  if (typeof value !== "string") throw new Error(`${name} deve ser texto.`);
  if (value.length > max) throw new Error(`${name} excede ${max} caracteres.`);
  return value.trim();
}

export function port(value: unknown, fallback?: number): number {
  if ((value === undefined || value === null || value === "") && fallback !== undefined) return fallback;
  const result = typeof value === "number" ? value : Number(value);
  if (!Number.isInteger(result) || result < 1 || result > 65535) {
    throw new Error("Porta inválida: use um inteiro entre 1 e 65535.");
  }
  return result;
}

export function stringArray(value: unknown, name = "Tags"): string[] {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value) || value.some((item) => typeof item !== "string")) {
    throw new Error(`${name} deve ser uma lista de textos.`);
  }
  return [...new Set(value.map((item) => item.trim()).filter(Boolean))].slice(0, 100);
}

/** Atomic replacement in the same directory. A failed write leaves the old file intact. */
export async function atomicWrite(filePath: string, data: string | Buffer): Promise<void> {
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  const temporary = `${filePath}.${process.pid}.${randomUUID()}.tmp`;
  let handle: Awaited<ReturnType<typeof fs.open>> | undefined;
  try {
    handle = await fs.open(temporary, "wx", 0o600);
    await handle.writeFile(data);
    await handle.sync();
    await handle.close();
    handle = undefined;
    await fs.rename(temporary, filePath);
  } finally {
    if (handle) await handle.close().catch(() => undefined);
    await fs.unlink(temporary).catch(() => undefined);
  }
}

export async function readTextFile(filePath: string, maxBytes = 20 * 1024 * 1024): Promise<string> {
  const stat = await fs.stat(filePath);
  if (!stat.isFile()) throw new Error("O caminho selecionado não é um arquivo.");
  if (stat.size > maxBytes) throw new Error(`Arquivo grande demais (limite: ${Math.floor(maxBytes / 1024 / 1024)} MiB).`);
  const bytes = await fs.readFile(filePath);
  if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe) {
    try {
      return new TextDecoder("utf-16le", { fatal: true }).decode(bytes.subarray(2));
    } catch {
      throw new Error("Codificação inválida. Salve o arquivo como UTF-8 ou UTF-16 com BOM.");
    }
  }
  if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
    const swapped = Buffer.from(bytes.subarray(2));
    swapped.swap16();
    try {
      return new TextDecoder("utf-16le", { fatal: true }).decode(swapped);
    } catch {
      throw new Error("Codificação inválida. Salve o arquivo como UTF-8 ou UTF-16 com BOM.");
    }
  }
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes).replace(/^\uFEFF/, "");
  } catch {
    throw new Error("Codificação inválida. Salve o arquivo como UTF-8 ou UTF-16 com BOM.");
  }
}

export function baseName(remotePath: string): string {
  const normalized = remotePath.replace(/[\\/]+$/, "");
  const name = normalized.split(/[\\/]/).pop();
  if (!name || name === "." || name === "..") throw new Error("Caminho remoto inválido.");
  return name;
}
