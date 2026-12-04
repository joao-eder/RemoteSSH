import { describe, expect, it } from "vitest";
import { normalizeQuickConnect, validatePort } from "./host";

describe("validatePort", () => {
  it("accepts the full TCP range", () => {
    expect(validatePort(1)).toBe(1);
    expect(validatePort("65535")).toBe(65535);
  });
  it.each([0, -1, 65536, 22.5, "22ssh", "", "abc"])("rejects %s", (value) => {
    expect(() => validatePort(value)).toThrow();
  });
});

describe("normalizeQuickConnect", () => {
  it("adds the SSH default port", () => expect(normalizeQuickConnect("root@example.com")).toBe("root@example.com:22"));
  it("accepts explicit ports", () => expect(normalizeQuickConnect("example.com:2222")).toBe("example.com:2222"));
  it("supports IPv6", () => expect(normalizeQuickConnect("ubuntu@[2001:db8::1]:2200")).toBe("ubuntu@[2001:db8::1]:2200"));
  it("supports ssh URLs", () => expect(normalizeQuickConnect("ssh://root@example.com:2022")).toBe("root@example.com:2022"));
  it.each(["", "user@", "host:0", "host:65536", "http://example.com", "ssh://host/path"])("rejects %s", (value) => {
    expect(() => normalizeQuickConnect(value)).toThrow();
  });
});
