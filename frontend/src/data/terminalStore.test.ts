// @vitest-environment jsdom
import { act } from "react";
import { cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { installBridge, type BridgeMock } from "../test/bridge";
import {
  activeTab,
  activateTab,
  closeTerminal,
  discardSerialSetup,
  initializeTerminalStore,
  openSerialSetup,
  openTerminal,
  terminalBuffer,
  clearTerminalBuffer,
  useTerminalState,
} from "./terminalStore";

let bridge: BridgeMock;

beforeEach(() => {
  bridge = installBridge();
  initializeTerminalStore();
});

/** The store keeps module state between tests: close every tab before the next one. */
afterEach(async () => {
  const { result } = renderHook(() => useTerminalState());
  const ids = [...result.current.terminals.map((terminal) => terminal.id)];
  for (const id of ids) await closeTerminal(id);
  discardSerialSetup();
  cleanup();
});

describe("terminalStore", () => {
  it("opens a terminal tab and makes it active", async () => {
    const info = await openTerminal({ kind: "local" }, "Local Terminal");
    expect(activeTab()).toBe(info.id);
    const { result } = renderHook(() => useTerminalState());
    expect(result.current.view).toBe("terminal");
    expect(result.current.terminals.map((t) => t.id)).toContain(info.id);
  });

  it("keeps the hosts view reachable while a serial setup is pending", async () => {
    const setupId = openSerialSetup();
    expect(activeTab()).toBe(setupId);
    const { result } = renderHook(() => useTerminalState());
    expect(result.current.pendingSerial).toBe(setupId);

    // connecting replaces the setup tab with the real session
    const info = await openTerminal({ kind: "serial", serial: { path: "/dev/ttyUSB0", baudRate: 9600 } } as never);
    expect(result.current.pendingSerial).toBeNull();
    expect(activeTab()).toBe(info.id);

    discardSerialSetup();
    expect(result.current.pendingSerial).toBeNull();
  });

  it("buffers terminal output and flags unread for background tabs", async () => {
    const first = await openTerminal({ kind: "local" });
    bridge.emitTerminalData({ sessionId: first.id, data: "hello" });
    expect(terminalBuffer(first.id)).toBe("hello");

    const second = await openTerminal({ kind: "local" });
    bridge.emitTerminalData({ sessionId: first.id, data: "!" });
    const { result } = renderHook(() => useTerminalState());
    expect(result.current.unread).toContain(first.id);
    expect(terminalBuffer(first.id)).toBe("hello!");

    // activating the tab clears the unread flag
    act(() => activateTab(first.id));
    expect(result.current.unread).not.toContain(first.id);
    expect(second.status).toBe("connecting");
  });

  it("caps the buffer size", async () => {
    const info = await openTerminal({ kind: "local" });
    bridge.emitTerminalData({ sessionId: info.id, data: "x".repeat(2_100_000) });
    expect(terminalBuffer(info.id).length).toBeLessThanOrEqual(2_000_000);
    clearTerminalBuffer(info.id);
    expect(terminalBuffer(info.id)).toBe("");
  });

  it("drops the tab and returns to hosts when the session closes", async () => {
    const info = await openTerminal({ kind: "local" });
    bridge.emitTerminalStatus({ sessionId: info.id, status: "error", message: "boom" });
    const { result } = renderHook(() => useTerminalState());
    expect(result.current.terminals.map((t) => t.id)).not.toContain(info.id);
    expect(result.current.view).toBe("hosts");
    expect(terminalBuffer(info.id)).toBe("");
  });

  it("closes a session through the backend and removes the tab", async () => {
    const first = await openTerminal({ kind: "local" });
    const second = await openTerminal({ kind: "local" });
    await closeTerminal(second.id);
    expect(bridge.lastCall("terminal:close")?.payload).toMatchObject({ sessionId: second.id });
    const { result } = renderHook(() => useTerminalState());
    expect(result.current.terminals.map((t) => t.id)).toEqual([first.id]);
    expect(activeTab()).toBe(first.id);
  });

  it("still resolves the hosts tab when nothing is open", () => {
    expect(activeTab()).toBe("hosts");
  });
});
