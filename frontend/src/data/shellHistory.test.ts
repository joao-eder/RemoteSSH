// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { sanitizeEntries, sessionCommands, shellHistory, useSessionHistory } from "./shellHistory";

const KEY = "remotessh.shellHistory";
const storage = new Map<string, string>();

beforeEach(() => {
  storage.clear();
  // jsdom under vitest does not expose a working window.localStorage; a
  // Map-backed stub is enough (the module only uses getItem/setItem).
  Object.defineProperty(window, "localStorage", {
    configurable: true,
    value: {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => storage.set(key, String(value)),
      removeItem: (key: string) => storage.delete(key),
      clear: () => storage.clear(),
    },
  });
  shellHistory.clear();
});

describe("sanitizeEntries", () => {
  it("rejects garbage and keeps only valid entries", () => {
    expect(sanitizeEntries(undefined)).toEqual([]);
    expect(sanitizeEntries("nope")).toEqual([]);
    expect(sanitizeEntries([{ command: "  ", at: 5 }, "x", null, { command: "ls", sessionId: 3, at: false }])).toEqual([
      // filter runs before map, so the valid item's fallback id is its filtered index
      { id: "sh-1", command: "ls", sessionId: "", sessionTitle: "", at: "" },
    ]);
  });

  it("caps the list at 500 keeping the newest", () => {
    const entries = Array.from({ length: 520 }, (_, i) => ({ id: `e${i}`, command: `cmd ${i}`, sessionId: "t1", sessionTitle: "srv", at: "" }));
    const result = sanitizeEntries(entries);
    expect(result).toHaveLength(500);
    expect(result[0].command).toBe("cmd 20");
    expect(result.at(-1)?.command).toBe("cmd 519");
  });
});

describe("shellHistory", () => {
  it("records commands, trims them and skips empty lines", () => {
    shellHistory.record("t1", "srv", "  systemctl status ssh  ");
    shellHistory.record("t1", "srv", "   ");
    expect(shellHistory.get()).toHaveLength(1);
    expect(shellHistory.get()[0]).toMatchObject({ command: "systemctl status ssh", sessionId: "t1", sessionTitle: "srv" });
    expect(shellHistory.get()[0].at).toBeTruthy();
  });

  it("collapses an immediate repeat of the same session's last command", () => {
    shellHistory.record("t1", "srv", "ls -la");
    const first = shellHistory.get()[0];
    shellHistory.record("t1", "srv", "ls -la");
    expect(shellHistory.get()).toHaveLength(1);
    expect(shellHistory.get()[0].at >= first.at).toBe(true);
    // a different session records its own line
    shellHistory.record("t2", "local", "ls -la");
    expect(shellHistory.get()).toHaveLength(2);
  });

  it("caps at 500 entries, dropping the oldest", () => {
    for (let i = 0; i < 505; i += 1) shellHistory.record("t1", "srv", `cmd-${i}`);
    expect(shellHistory.get()).toHaveLength(500);
    expect(shellHistory.get()[0].command).toBe("cmd-5");
  });

  it("persists to localStorage and updates it on remove/clear", () => {
    shellHistory.record("t1", "srv", "df -h");
    const stored = JSON.parse(storage.get(KEY)!);
    expect(stored).toHaveLength(1);
    expect(stored[0].command).toBe("df -h");

    const id = shellHistory.get()[0].id;
    shellHistory.remove(id);
    expect(shellHistory.get()).toHaveLength(0);
    expect(JSON.parse(storage.get(KEY)!)).toHaveLength(0);

    shellHistory.record("t1", "srv", "whoami");
    shellHistory.clear();
    expect(shellHistory.get()).toHaveLength(0);
    expect(JSON.parse(storage.get(KEY)!)).toHaveLength(0);
  });

  it("writes storage that loadState can parse back (reload path)", () => {
    shellHistory.record("t1", "srv", "docker ps");
    // what a reloaded page would read back: the stored JSON re-parsed and sanitized
    const reloaded = sanitizeEntries(JSON.parse(storage.get(KEY)!));
    expect(reloaded).toHaveLength(1);
    expect(reloaded[0]).toMatchObject({ command: "docker ps", sessionId: "t1", sessionTitle: "srv" });
  });

  it("sessionCommands deduplicates keeping the latest occurrence, newest last", () => {
    shellHistory.record("t1", "srv", "ls");
    shellHistory.record("t1", "srv", "cd /var");
    shellHistory.record("t1", "srv", "ls");
    shellHistory.record("t2", "local", "pwd");
    expect(sessionCommands("t1")).toEqual(["cd /var", "ls"]);
    expect(sessionCommands("t2")).toEqual(["pwd"]);
  });

  it("useSessionHistory subscribes to the store", () => {
    const { result } = renderHook(() => useSessionHistory("t1"));
    expect(result.current).toEqual([]);
    act(() => shellHistory.record("t1", "srv", "uptime"));
    expect(result.current).toEqual(["uptime"]);
  });
});
