import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { describeHostKey, knownHostFromKey } from "./hostKeys";

function encodedKey(type = "ssh-ed25519", body = "A" .repeat(32)): Buffer {
  const typeBuffer = Buffer.from(type, "ascii");
  const prefix = Buffer.alloc(4);
  prefix.writeUInt32BE(typeBuffer.length, 0);
  return Buffer.concat([prefix, typeBuffer, Buffer.from(body, "ascii")]);
}

describe("describeHostKey", () => {
  it("extracts the key type and a SHA256 fingerprint without padding", () => {
    const key = encodedKey();
    const described = describeHostKey("example.com", 22, key);
    expect(described.keyType).toBe("ssh-ed25519");
    expect(described.publicKey).toBe(key.toString("base64"));
    const expected = `SHA256:${createHash("sha256").update(key).digest("base64").replace(/=+$/, "")}`;
    expect(described.fingerprint).toBe(expected);
  });
  it("rejects truncated and malformed keys", () => {
    expect(() => describeHostKey("example.com", 22, Buffer.alloc(3))).toThrow(/truncada/);
    expect(() => describeHostKey("example.com", 22, Buffer.from([0, 0, 0, 200, 1]))).toThrow(/inválida/);
  });
});

describe("knownHostFromKey", () => {
  it("lowercases the hostname and preserves identity when replacing", () => {
    const described = describeHostKey("Example.COM", 2222, encodedKey());
    const created = knownHostFromKey("Example.COM", 2222, described);
    expect(created.hostname).toBe("example.com");
    expect(created.port).toBe(2222);
    const replaced = knownHostFromKey("example.com", 2222, described, created);
    expect(replaced.id).toBe(created.id);
    expect(replaced.createdAt).toBe(created.createdAt);
  });
});
