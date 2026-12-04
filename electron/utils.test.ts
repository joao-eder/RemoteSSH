import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { atomicWrite, baseName, port, readTextFile, stringArray } from "./utils";

const directories: string[] = [];
afterEach(async () => {
  await Promise.all(directories.splice(0).map((directory) => rm(directory, { recursive: true, force: true })));
});

async function temporaryFile(name: string): Promise<string> {
  const directory = await mkdtemp(path.join(tmpdir(), "remotessh-test-"));
  directories.push(directory);
  return path.join(directory, name);
}

describe("atomicWrite", () => {
  it("writes and replaces files, leaving no temporary residue", async () => {
    const filePath = await temporaryFile("state.json");
    await atomicWrite(filePath, "first");
    expect(await readFile(filePath, "utf8")).toBe("first");
    await atomicWrite(filePath, "second");
    expect(await readFile(filePath, "utf8")).toBe("second");
    const siblings = (await (await import("node:fs/promises")).readdir(path.dirname(filePath))).filter((entry) => entry.endsWith(".tmp"));
    expect(siblings).toHaveLength(0);
  });
});

describe("readTextFile", () => {
  it("decodes UTF-8 with BOM", async () => {
    const filePath = await temporaryFile("utf8.csv");
    await writeFile(filePath, Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from("Hostname/IP\n1.2.3.4", "utf8")]));
    expect(await readTextFile(filePath)).toBe("Hostname/IP\n1.2.3.4");
  });
  it("decodes UTF-16LE with BOM", async () => {
    const filePath = await temporaryFile("utf16.csv");
    await writeFile(filePath, Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from("Hostname/IP", "utf16le")]));
    expect(await readTextFile(filePath)).toBe("Hostname/IP");
  });
  it("rejects invalid encodings instead of guessing", async () => {
    const filePath = await temporaryFile("binary.bin");
    await writeFile(filePath, Buffer.from([0xff, 0xfe, 0x00, 0xd8, 0x00, 0x00]));
    await expect(readTextFile(filePath)).rejects.toThrow(/Codificação inválida/);
  });
});

describe("port", () => {
  it("accepts integers 1..65535 and applies the fallback", () => {
    expect(port(22)).toBe(22);
    expect(port("65535")).toBe(65535);
    expect(port(undefined, 23)).toBe(23);
  });
  it.each([0, -1, 65536, 22.5, "abc"])("rejects %s", (value) => {
    expect(() => port(value)).toThrow();
  });
});

describe("stringArray", () => {
  it("trims, deduplicates and caps tags", () => {
    expect(stringArray([" a ", "a", "b"])).toEqual(["a", "b"]);
    expect(stringArray(undefined)).toEqual([]);
  });
  it("rejects non-string entries", () => {
    expect(() => stringArray([1])).toThrow();
  });
});

describe("baseName", () => {
  it("returns the final path segment", () => {
    expect(baseName("/srv/app/file.txt")).toBe("file.txt");
    expect(baseName("/srv/app/dir/")).toBe("dir");
  });
  it("rejects dot segments", () => {
    expect(() => baseName("/srv/..")).toThrow();
  });
});
