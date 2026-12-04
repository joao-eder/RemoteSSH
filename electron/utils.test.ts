import { mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  assertRecord, atomicWrite, baseName, clone, errorMessage, optionalString, port, readTextFile, requiredString, stringArray,
} from "./utils";

const directories: string[] = [];
afterEach(async () => {
  await Promise.all(directories.splice(0).map((directory) => rm(directory, { recursive: true, force: true })));
});

async function temporaryFile(name: string): Promise<string> {
  const directory = await mkdtemp(path.join(tmpdir(), "remotessh-test-"));
  directories.push(directory);
  return path.join(directory, name);
}

describe("port", () => {
  it("accepts integers in range, as number or numeric text", () => {
    expect(port(22)).toBe(22);
    expect(port("2222")).toBe(2222);
    expect(port(65535)).toBe(65535);
    expect(port(1)).toBe(1);
  });
  it("falls back when empty and a fallback is given", () => {
    expect(port(undefined, 22)).toBe(22);
    expect(port(null, 23)).toBe(23);
    expect(port("", 22)).toBe(22);
  });
  it.each([0, -1, 65536, 22.5, "abc", undefined])("rejects invalid values: %s", (value) => {
    expect(() => port(value)).toThrow();
  });
  it("rejects when invalid and no fallback is given", () => {
    expect(() => port(undefined)).toThrow();
    expect(() => port(null)).toThrow();
  });
});

describe("requiredString / optionalString", () => {
  it("requires non-empty text and trims it", () => {
    expect(requiredString("  x ")).toBe("x");
    expect(() => requiredString("   ")).toThrow();
    expect(() => requiredString(undefined)).toThrow();
    expect(() => requiredString(42)).toThrow();
  });
  it("enforces the maximum length", () => {
    expect(() => requiredString("a".repeat(11), "Campo", 10)).toThrow("10");
  });
  it("treats empty/null as absent and validates the type", () => {
    expect(optionalString(undefined)).toBeUndefined();
    expect(optionalString(null)).toBeUndefined();
    expect(optionalString("")).toBeUndefined();
    expect(optionalString(" y ")).toBe("y");
    expect(() => optionalString(7)).toThrow();
  });
});

describe("stringArray", () => {
  it("trims, removes empties, deduplicates and caps at 100", () => {
    expect(stringArray([" a ", "a", "", "b"])).toEqual(["a", "b"]);
    expect(stringArray(undefined)).toEqual([]);
    expect(stringArray(null)).toEqual([]);
    expect(stringArray(Array.from({ length: 120 }, (_, i) => `x${i}`))).toHaveLength(100);
    expect(() => stringArray([1, 2])).toThrow();
    expect(() => stringArray("nope")).toThrow();
  });
});

describe("assertRecord / clone / errorMessage", () => {
  it("only accepts plain objects", () => {
    expect(() => assertRecord(null)).toThrow();
    expect(() => assertRecord([1])).toThrow();
    expect(() => assertRecord("x")).toThrow();
    assertRecord({ a: 1 });
  });
  it("clones deeply without sharing references", () => {
    const value = { nested: { list: [1] } };
    const copy = clone(value);
    copy.nested.list.push(2);
    expect(value.nested.list).toEqual([1]);
  });
  it("extracts useful messages", () => {
    expect(errorMessage(new Error("boom"))).toBe("boom");
    expect(errorMessage("texto")).toBe("texto");
    expect(errorMessage(undefined)).toBeTruthy();
  });
});

describe("atomicWrite", () => {
  it("writes and replaces without leaving .tmp files behind", async () => {
    const file = await temporaryFile("state.json");
    await atomicWrite(file, '{"v":1}');
    expect(await readFile(file, "utf8")).toBe('{"v":1}');
    await atomicWrite(file, Buffer.from("segundo"));
    expect(await readFile(file, "utf8")).toBe("segundo");
    const leftovers = (await readdir(path.dirname(file))).filter((name) => name.endsWith(".tmp"));
    expect(leftovers).toEqual([]);
  });
});

describe("readTextFile", () => {
  it("decodes UTF-8 with BOM (stripping it)", async () => {
    const file = await temporaryFile("utf8.csv");
    await writeFile(file, Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from("Label\nsrv")]));
    expect(await readTextFile(file)).toBe("Label\nsrv");
  });
  it("decodes UTF-16LE with BOM", async () => {
    const file = await temporaryFile("utf16.csv");
    await writeFile(file, Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from("Hostname/IP", "utf16le")]));
    expect(await readTextFile(file)).toBe("Hostname/IP");
  });
  it("rejects invalid UTF-8 instead of guessing", async () => {
    const file = await temporaryFile("broken.csv");
    await writeFile(file, Buffer.from([0x61, 0xc3, 0x28])); // 0xc3 starts a 2-byte sequence; 0x28 is not a continuation byte
    await expect(readTextFile(file)).rejects.toThrow(/Codificação inválida/);
  });
  it("rejects broken UTF-16 payloads", async () => {
    const file = await temporaryFile("swapped.csv");
    await writeFile(file, Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from([0x00, 0xdc])])); // lone low surrogate
    await expect(readTextFile(file)).rejects.toThrow(/Codificação inválida/);
  });
  it("rejects missing files and non-files", async () => {
    await expect(readTextFile(path.join(tmpdir(), `remotessh-missing-${Date.now()}.csv`))).rejects.toThrow();
  });
});

describe("baseName", () => {
  it("returns the last path segment for both separators", () => {
    expect(baseName("/var/log/syslog")).toBe("syslog");
    expect(baseName("C:\\temp\\arquivo.txt")).toBe("arquivo.txt");
    expect(baseName("/var/log/")).toBe("log");
  });
  it("rejects dot segments", () => {
    expect(() => baseName(".")).toThrow();
    expect(() => baseName("..")).toThrow();
    expect(() => baseName("/a/..")).toThrow();
  });
});
