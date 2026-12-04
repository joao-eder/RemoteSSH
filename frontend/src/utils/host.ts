export function validatePort(value: string | number): number {
  const port = Number(value);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("A porta deve ser um número inteiro entre 1 e 65535.");
  return port;
}

export function normalizeQuickConnect(input: string): string {
  let value = input.trim();
  if (value.includes("://")) {
    const url = new URL(value);
    if (url.protocol !== "ssh:" || url.search || url.hash || (url.pathname && url.pathname !== "/")) throw new Error("Use ssh://[usuário@]host[:porta].");
    value = `${url.username ? `${decodeURIComponent(url.username)}@` : ""}${url.hostname}${url.port ? `:${url.port}` : ""}`;
  }
  const match = /^(?:([^@\s]+)@)?(\[[\da-fA-F:.]+\]|[^\s:@/]+)(?::(\d{1,5}))?$/.exec(value);
  if (!match) throw new Error("Use o formato [usuário@]host[:porta].");
  const [, username, hostname, rawPort] = match;
  const port = rawPort ? validatePort(rawPort) : 22;
  return `${username ? `${username}@` : ""}${hostname}:${port}`;
}
