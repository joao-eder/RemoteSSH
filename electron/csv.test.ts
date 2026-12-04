import { describe, expect, it } from "vitest";
import type { Group, Host } from "../shared/types";
import { CSV_HEADER, CsvError, deduplicateHosts, hostIdentity, hostsFromCsv, hostsToCsv, parseCsvRows } from "./csv";

function host(overrides: Partial<Host> = {}): Host {
  const timestamp = "2026-01-01T00:00:00.000Z";
  return {
    id: "h1", label: "Web 01", address: "192.0.2.10", port: 22, protocol: "ssh",
    username: "ubuntu", tags: [], createdAt: timestamp, updatedAt: timestamp, ...overrides,
  };
}

const group = (id: string, name: string, parentId?: string): Group => ({ id, name, parentId, hostCount: 0 });

describe("parseCsvRows", () => {
  it("parses RFC 4180 quoted fields with commas, quotes and line breaks", () => {
    const rows = parseCsvRows('Label,Hostname/IP\n"Big, ""old"" server","10.0.0.1"\n"multi\nline","10.0.0.2"');
    expect(rows[0].cells).toEqual(["Label", "Hostname/IP"]);
    expect(rows[1].cells).toEqual(['Big, "old" server', "10.0.0.1"]);
    expect(rows[2].cells).toEqual(["multi\nline", "10.0.0.2"]);
    expect(rows[2].line).toBe(3);
  });
  it("rejects unbalanced quotes", () => {
    expect(() => parseCsvRows('Label\n"unterminated')).toThrow(CsvError);
    expect(() => parseCsvRows("Label\nafter\"quote")).toThrow(CsvError);
  });
  it("ignores blank lines", () => {
    expect(parseCsvRows("a,b\n\n\n1,2")).toHaveLength(2);
  });
});

describe("hostsFromCsv", () => {
  it("roundtrips through hostsToCsv preserving fields", () => {
    const original = [host({ tags: ["web", "critical"], groupPath: "Clients/Production" })];
    const groups = [group("g1", "Clients"), group("g2", "Production", "g1")];
    const parsed = hostsFromCsv(hostsToCsv(groups, original));
    expect(parsed.hosts).toHaveLength(1);
    const restored = parsed.hosts[0];
    expect(restored.label).toBe("Web 01");
    expect(restored.address).toBe("192.0.2.10");
    expect(restored.port).toBe(22);
    expect(restored.protocol).toBe("ssh");
    expect(restored.username).toBe("ubuntu");
    expect(restored.groupPath).toBe("Clients/Production");
    expect(restored.tags).toEqual(["web", "critical"]);
    expect(parsed.groups.map((item) => item.name)).toEqual(["Clients", "Production"]);
  });
  it("roundtrips the Telnet port and rejects invalid values", () => {
    const original = [host({ telnetPort: 3023 })];
    const parsed = hostsFromCsv(hostsToCsv([], original));
    expect(parsed.hosts[0].telnetPort).toBe(3023);
    expect(hostsFromCsv("Hostname/IP,Telnet Port\n10.0.0.9,").hosts[0].telnetPort).toBeUndefined();
    expect(() => hostsFromCsv("Hostname/IP,Telnet Port\n10.0.0.9,70000")).toThrow(CsvError);
  });
  it("accepts semicolon delimiters and header aliases", () => {
    const parsed = hostsFromCsv("Nome;Hostname/IP;Porta;Protocolo;Usuário;Senha\nsrv;10.0.0.5;2222;telnet;root;secret");
    expect(parsed.hosts[0]).toMatchObject({ label: "srv", address: "10.0.0.5", port: 2222, protocol: "telnet", username: "root" });
    expect(parsed.passwords[0].password).toBe("secret");
  });
  it("strips a UTF-8 BOM from the header", () => {
    const parsed = hostsFromCsv("\uFEFFHostname/IP\n10.0.0.9");
    expect(parsed.hosts[0].address).toBe("10.0.0.9");
  });
  it("reports the failing line number for invalid rows", () => {
    expect(() => hostsFromCsv("Hostname/IP,Port\n10.0.0.1,22\n10.0.0.2,70000")).toThrow(/Linha 3/);
    expect(() => hostsFromCsv("Hostname/IP,Protocol\n10.0.0.1,mosh")).toThrow(/Linha 2/);
  });
  it("rejects duplicated or missing required headers", () => {
    expect(() => hostsFromCsv("Hostname/IP,Hostname/IP\n1.1.1.1,2.2.2.2")).toThrow(/mais de uma vez/);
    expect(() => hostsFromCsv("Label,Port\nx,22")).toThrow(/Hostname\/IP/);
  });
});

describe("hostsToCsv", () => {
  it("never exports passwords or secrets", () => {
    const csv = hostsToCsv([], [host()]);
    expect(csv).toContain(CSV_HEADER.join(","));
    expect(csv.toLowerCase()).not.toContain("password=");
    const rows = csv.replace(/^\uFEFF/, "").trim().split(/\r\n/);
    expect(rows[0].split(",")).toEqual([...CSV_HEADER]);
    const cells = rows[1].split(",");
    expect(cells.at(-1)).toBe(""); // Password column is always empty on export
    expect(cells.at(-2)).toBe("ubuntu");
  });
  it("escapes commas and quotes in labels", () => {
    const csv = hostsToCsv([], [host({ label: 'A, "quoted" label' })]);
    expect(csv).toContain('"A, ""quoted"" label"');
  });
});

describe("deduplicateHosts", () => {
  it("deduplicates by normalized username@address:port/protocol", () => {
    const existing = [host()];
    const incoming = [
      host({ id: "h2", label: "Different label", address: "192.0.2.10", username: "Ubuntu" }),
      host({ id: "h3", address: "192.0.2.11" }),
    ];
    const result = deduplicateHosts(existing, incoming);
    expect(result.skipped).toBe(1);
    expect(result.hosts.map((item) => item.id)).toEqual(["h3"]);
  });
  it("distinguishes hosts by port and protocol", () => {
    expect(hostIdentity(host())).not.toBe(hostIdentity(host({ port: 2222 })));
    expect(hostIdentity(host())).not.toBe(hostIdentity(host({ protocol: "telnet" })));
  });
});
