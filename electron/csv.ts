import type { Group, Host, Protocol } from "../shared/types";
import { id, now } from "./utils";

export const CSV_HEADER = ["Groups", "Label", "Tags", "Hostname/IP", "Protocol", "Port", "Telnet Port", "Username", "Password"] as const;

type Column = "group" | "label" | "tags" | "address" | "protocol" | "port" | "telnetPort" | "username" | "password";
type ParsedRow = { cells: string[]; line: number };
export type ParsedHostsFile = {
  groups: Group[];
  hosts: Host[];
  passwords: Array<{ hostId: string; password: string }>;
};

export class CsvError extends Error {
  override readonly name = "CsvError";
}

const ALIASES: Record<string, Column> = {
  groups: "group", group: "group", folder: "group", grupo: "group", grupos: "group",
  label: "label", name: "label", alias: "label", nome: "label",
  tags: "tags", tag: "tags", etiquetas: "tags",
  "hostname/ip": "address", hostname: "address", host: "address", ip: "address", address: "address",
  "endereço": "address", endereco: "address",
  protocol: "protocol",
  protocolo: "protocol",
  port: "port", porta: "port",
  "telnet port": "telnetPort", telnetport: "telnetPort", "porta telnet": "telnetPort", portatelnet: "telnetPort", telnet: "telnetPort",
  username: "username", user: "username", login: "username", usuário: "username", usuario: "username",
  password: "password", senha: "password",
};

function normalizeHeader(value: string): string {
  return value.trim().toLocaleLowerCase().replace(/^\uFEFF/, "");
}

function detectDelimiter(text: string): "," | ";" | "\t" {
  const counts = { ",": 0, ";": 0, "\t": 0 };
  let quoted = false;
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    if (char === '"') {
      if (quoted && text[index + 1] === '"') index += 1;
      else quoted = !quoted;
    } else if (!quoted && (char === "\r" || char === "\n")) {
      break;
    } else if (!quoted && (char === "," || char === ";" || char === "\t")) {
      counts[char] += 1;
    }
  }
  if (counts["\t"] > counts[","] && counts["\t"] > counts[";"]) return "\t";
  return counts[";"] > counts[","] ? ";" : ",";
}

/** Strict RFC-4180-style parser, with automatic comma/semicolon/tab delimiter detection. */
export function parseCsvRows(text: string): ParsedRow[] {
  const source = text.replace(/^\uFEFF/, "");
  if (!source.trim()) return [];
  const delimiter = detectDelimiter(source);
  const rows: ParsedRow[] = [];
  let cells: string[] = [];
  let field = "";
  let line = 1;
  let rowLine = 1;
  let quoted = false;
  let quoteClosed = false;
  let fieldStarted = false;

  const finishField = () => {
    cells.push(field);
    field = "";
    fieldStarted = false;
    quoteClosed = false;
  };
  const finishRow = () => {
    finishField();
    if (cells.some((cell) => cell.trim())) rows.push({ cells, line: rowLine });
    cells = [];
    rowLine = line + 1;
  };

  for (let index = 0; index < source.length; index += 1) {
    const char = source[index];
    if (quoted) {
      if (char === '"') {
        if (source[index + 1] === '"') {
          field += '"';
          index += 1;
        } else {
          quoted = false;
          quoteClosed = true;
        }
      } else {
        field += char;
        if (char === "\n") line += 1;
        else if (char === "\r" && source[index + 1] !== "\n") line += 1;
      }
      continue;
    }
    if (quoteClosed) {
      if (char === delimiter) {
        finishField();
        continue;
      }
      if (char === "\r" || char === "\n") {
        if (char === "\r" && source[index + 1] === "\n") index += 1;
        finishRow();
        line += 1;
        continue;
      }
      if (char === " " || char === "\t") continue;
      throw new CsvError(`CSV inválido na linha ${line}: há caracteres depois das aspas de fechamento.`);
    }
    if (char === '"') {
      if (fieldStarted || field.length) {
        throw new CsvError(`CSV inválido na linha ${line}: aspas no meio de um campo não entre aspas.`);
      }
      quoted = true;
      fieldStarted = true;
    } else if (char === delimiter) {
      finishField();
    } else if (char === "\r" || char === "\n") {
      if (char === "\r" && source[index + 1] === "\n") index += 1;
      finishRow();
      line += 1;
    } else {
      field += char;
      fieldStarted = true;
    }
  }
  if (quoted) throw new CsvError(`CSV inválido: campo entre aspas iniciado na linha ${rowLine} não foi fechado.`);
  if (fieldStarted || field || cells.length || quoteClosed) finishRow();
  return rows;
}

export function hostsFromCsv(text: string): ParsedHostsFile {
  const [header, ...rows] = parseCsvRows(text);
  if (!header) throw new CsvError("O arquivo está vazio.");
  const columns = header.cells.map((cell) => ALIASES[normalizeHeader(cell)]);
  if (!columns.includes("address")) throw new CsvError('O CSV precisa de uma coluna "Hostname/IP".');
  const seenColumns = new Set<Column>();
  for (const column of columns) {
    if (!column) continue;
    if (seenColumns.has(column)) throw new CsvError(`A coluna "${column}" aparece mais de uma vez no cabeçalho.`);
    seenColumns.add(column);
  }

  const timestamp = now();
  const hosts: Host[] = [];
  const passwords: ParsedHostsFile["passwords"] = [];
  const groupIds = new Map<string, string>();
  const groupNames = new Map<string, string>();
  const parents = new Map<string, string | undefined>();
  const getGroup = (parts: string[]): string | undefined => {
    let parentId: string | undefined;
    let groupId: string | undefined;
    let pathKey = "";
    for (const part of parts) {
      pathKey = pathKey ? `${pathKey}/${part}` : part;
      const lookup = pathKey.toLocaleLowerCase();
      if (!groupIds.has(lookup)) {
        groupId = id();
        groupIds.set(lookup, groupId);
        groupNames.set(lookup, part);
        parents.set(lookup, parentId);
      }
      groupId = groupIds.get(lookup);
      parentId = groupId;
    }
    return groupId;
  };

  for (const row of rows) {
    const get = (column: Column) => {
      const index = columns.indexOf(column);
      return index < 0 ? "" : (row.cells[index] ?? "").trim();
    };
    const passwordIndex = columns.indexOf("password");
    const password = passwordIndex < 0 ? "" : (row.cells[passwordIndex] ?? "");
    const address = get("address");
    if (!address) throw new CsvError(`Linha ${row.line}: Hostname/IP é obrigatório.`);
    const protocolText = get("protocol").toLocaleLowerCase();
    const protocolValue = protocolText || "ssh";
    if (protocolValue !== "ssh" && protocolValue !== "telnet") {
      throw new CsvError(`Linha ${row.line}: protocolo "${protocolText}" inválido (use ssh ou telnet).`);
    }
    const protocol: Protocol = protocolValue;
    const portText = get("port");
    const parsedPort = portText ? Number(portText) : protocol === "telnet" ? 23 : 22;
    if (!Number.isInteger(parsedPort) || parsedPort < 1 || parsedPort > 65535) {
      throw new CsvError(`Linha ${row.line}: porta inválida "${portText}".`);
    }
    const telnetPortText = get("telnetPort");
    let telnetPort: number | undefined;
    if (telnetPortText) {
      telnetPort = Number(telnetPortText);
      if (!Number.isInteger(telnetPort) || telnetPort < 1 || telnetPort > 65535) {
        throw new CsvError(`Linha ${row.line}: porta Telnet inválida "${telnetPortText}".`);
      }
    }
    const groupParts = get("group").split("/").map((part) => part.trim()).filter(Boolean);
    getGroup(groupParts);
    const hostId = id();
    if (password) passwords.push({ hostId, password });
    hosts.push({
      id: hostId,
      label: get("label") || address,
      address,
      port: parsedPort,
      telnetPort,
      protocol,
      username: get("username"),
      groupPath: groupParts.length ? groupParts.join("/") : undefined,
      tags: get("tags").split(/[;,]/).map((tag) => tag.trim()).filter(Boolean),
      createdAt: timestamp,
      updatedAt: timestamp,
    });
  }

  const groups: Group[] = [...groupIds].map(([pathKey, groupId]) => {
    const prefix = pathKey.endsWith("/") ? pathKey : `${pathKey}/`;
    const hostCount = hosts.filter((host) => {
      const hostPath = host.groupPath?.toLocaleLowerCase() ?? "";
      return hostPath === pathKey || hostPath.startsWith(prefix);
    }).length;
    return { id: groupId, name: groupNames.get(pathKey) ?? pathKey, parentId: parents.get(pathKey), hostCount };
  });
  return { groups, hosts, passwords };
}

function escapeCsv(value: string): string {
  return /[",\r\n;]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

export function hostsToCsv(groups: Group[], hosts: Host[]): string {
  const byId = new Map(groups.map((group) => [group.id, group]));
  const pathFor = (host: Host): string => {
    if (host.groupPath) return host.groupPath;
    return "";
  };
  // Resolve a legacy groupId if one is supplied by an older persisted state, without changing Host.
  const legacyPath = (host: Host): string => {
    const legacyId = (host as Host & { groupId?: string }).groupId;
    if (!legacyId) return pathFor(host);
    const parts: string[] = [];
    let current = byId.get(legacyId);
    const visited = new Set<string>();
    while (current && !visited.has(current.id)) {
      visited.add(current.id);
      parts.unshift(current.name);
      current = current.parentId ? byId.get(current.parentId) : undefined;
    }
    return parts.join("/");
  };
  const lines = hosts.map((host) => [
    legacyPath(host), host.label, host.tags.join(";"), host.address,
    host.protocol, String(host.port), host.telnetPort ? String(host.telnetPort) : "", host.username, "",
  ].map(escapeCsv).join(","));
  return `\uFEFF${[CSV_HEADER.join(","), ...lines].join("\r\n")}\r\n`;
}

export function hostIdentity(host: Pick<Host, "username" | "address" | "port" | "protocol">): string {
  return `${host.username.trim().toLocaleLowerCase()}@${host.address.trim().toLocaleLowerCase()}:${host.port}/${host.protocol}`;
}

export function deduplicateHosts(existing: Host[], incoming: Host[]): { hosts: Host[]; skipped: number } {
  const identities = new Set(existing.map(hostIdentity));
  const hosts: Host[] = [];
  let skipped = 0;
  for (const host of incoming) {
    const identity = hostIdentity(host);
    if (identities.has(identity)) {
      skipped += 1;
      continue;
    }
    identities.add(identity);
    hosts.push(host);
  }
  return { hosts, skipped };
}

export const CSV_TEMPLATE = `\uFEFF${CSV_HEADER.join(",")}\r\n`;
