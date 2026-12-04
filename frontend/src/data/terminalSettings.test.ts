// @vitest-environment jsdom
import { renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { TERMINAL_FONTS, TERMINAL_THEMES, sanitizeState, terminalSettings, useTerminalSettings } from "./terminalSettings";

const KEY = "remotessh.terminalSettings";
// jsdom under vitest does not expose window.localStorage; a Map-backed stub is
// enough (the module only uses getItem/setItem).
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
});

describe("terminalSettings", () => {
  it("sanitizeState falls back to the defaults for broken or empty data", () => {
    expect(sanitizeState({})).toMatchObject({ themeId: "ratp-dark", fontFamily: TERMINAL_FONTS[0], fontSize: 14, scrollback: 10_000 });
    expect(sanitizeState({ themeId: "nope", fontFamily: "", fontSize: Number.NaN, scrollback: undefined as unknown as number })).toMatchObject({
      themeId: "ratp-dark",
      fontFamily: TERMINAL_FONTS[0],
      fontSize: 14,
      scrollback: 10_000,
    });
  });

  it("sanitizeState clamps stored values: unknown theme, out-of-range font size and scrollback", () => {
    expect(sanitizeState({ themeId: "nope", fontFamily: "x", fontSize: 99, scrollback: 5 })).toMatchObject({ themeId: "ratp-dark", fontSize: 24, scrollback: 100 });
    expect(sanitizeState({ themeId: "kanagawa-wave", fontFamily: "Consolas", fontSize: 3, scrollback: 900_000 })).toMatchObject({
      themeId: "kanagawa-wave",
      fontFamily: "Consolas",
      fontSize: 10,
      scrollback: 100_000,
    });
  });

  it("clamps new values and persists them", () => {
    terminalSettings.set({ fontSize: 100 });
    expect(terminalSettings.get().fontSize).toBe(24);
    terminalSettings.set({ fontSize: 1 });
    expect(terminalSettings.get().fontSize).toBe(10);
    terminalSettings.set({ scrollback: 10 });
    expect(terminalSettings.get().scrollback).toBe(100);
    terminalSettings.set({ scrollback: 500_000 });
    expect(terminalSettings.get().scrollback).toBe(100_000);
    expect(JSON.parse(storage.get(KEY)!)).toMatchObject({ fontSize: 10, scrollback: 100_000 });
  });

  it("notifies subscribers on set", () => {
    const listener = vi.fn();
    const unsubscribe = terminalSettings.subscribe(listener);
    terminalSettings.set({ fontSize: 18 });
    expect(listener).toHaveBeenCalled();
    unsubscribe();
  });

  it("resolves the active theme object for the hook", () => {
    terminalSettings.set({ themeId: "hacker-green" });
    const { result } = renderHook(() => useTerminalSettings());
    expect(result.current.theme?.id).toBe("hacker-green");
    expect(TERMINAL_THEMES).toHaveLength(10); // the design's full theme list
  });
});
