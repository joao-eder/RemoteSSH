// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { HostDetails } from "./HostDetails";
import { installBridge, type BridgeMock } from "../test/bridge";
import { refreshState } from "../data/appStore";
import type { Host } from "../../../shared/types";

let bridge: BridgeMock;
let user: ReturnType<typeof userEvent.setup>;

beforeEach(async () => {
  bridge = installBridge();
  // a fresh user-event instance per test: a shared one keeps internal keyboard
  // state across tests and silently misfires later interactions
  user = userEvent.setup();
  // the appStore keeps module state across tests: re-sync it with the new bridge
  await refreshState();
});
afterEach(() => cleanup());

const addressInput = () => screen.getByPlaceholderText("IP or Hostname");
const labelInput = () => screen.getByPlaceholderText("Label");
const passwordInput = () => screen.getByPlaceholderText("Password");
const connectButton = () => screen.getByRole("button", { name: "Connect" });
const savedHost = (overrides: Partial<Host> = {}): Host => ({
  id: "h1", label: "srv", address: "10.0.0.5", protocol: "ssh", port: 22, username: "root", tags: [],
  createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z", ...overrides,
});

/** waits for the 450ms autosave debounce to flush */
const flushSave = () => waitFor(() => expect(bridge.callsOf("hosts:upsert").length).toBeGreaterThan(0), { timeout: 3000 });

describe("HostDetails", () => {
  it("keeps Connect disabled without an address", async () => {
    render(<HostDetails isNew onClose={() => undefined} />);
    expect(connectButton()).toBeDisabled();
    await user.type(addressInput(), "10.0.0.9");
    expect(connectButton()).toBeEnabled();
  });

  it("auto-saves a new host after the debounce", async () => {
    render(<HostDetails isNew onClose={() => undefined} />);
    await user.type(addressInput(), "10.0.0.9");
    await user.type(labelInput(), "Lab SRV");
    await flushSave();
    expect(bridge.lastCall("hosts:upsert")?.payload).toMatchObject({ address: "10.0.0.9", label: "Lab SRV", protocol: "ssh" });
  });

  it("does not touch the hosts store while the password is being typed", async () => {
    render(<HostDetails isNew onClose={() => undefined} />);
    await user.type(addressInput(), "10.0.0.9");
    await flushSave();
    const savesBefore = bridge.callsOf("hosts:upsert").length;
    await user.type(passwordInput(), "secreta");
    await new Promise((resolve) => setTimeout(resolve, 600)); // longer than the debounce
    expect(bridge.callsOf("hosts:upsert").length).toBe(savesBefore);
  });

  it("commits the typed password on blur and keeps the credential linked on later auto-saves", async () => {
    // regression: a stale draft.credentialId made the next auto-save unlink (and
    // effectively delete) the saved password
    const existing = savedHost();
    bridge.set({ hosts: [existing] });
    await refreshState();
    render(<HostDetails host={existing} onClose={() => undefined} />);

    await user.type(passwordInput(), "secreta");
    // blur via real keyboard event: React maps onBlur to focusout, which
    // fireEvent.blur does not dispatch
    await user.tab();

    // password → credential created and linked to the host
    await waitFor(() => expect(bridge.state.credentials).toHaveLength(1), { timeout: 3000 });
    const credentialId = bridge.state.credentials[0].id;
    await waitFor(() => expect(bridge.state.hosts[0]?.credentialId).toBe(credentialId), { timeout: 3000 });
    await refreshState();

    // any later auto-save must keep the credential linked (not undefined)
    await user.type(labelInput(), "X");
    await waitFor(
      () => {
        const payload = bridge.lastCall("hosts:upsert")?.payload as Record<string, unknown>;
        expect(payload).toMatchObject({ credentialId });
      },
      { timeout: 3000 },
    );
  });

  it("removes the saved password through the × button", async () => {
    bridge.set({
      hosts: [savedHost({ credentialId: "c1" })],
      credentials: [{ id: "c1", type: "password", label: "srv — senha", username: "root", hasPassphrase: true, createdAt: "", updatedAt: "" }],
    });
    await refreshState();
    render(<HostDetails host={savedHost({ credentialId: "c1" })} onClose={() => undefined} />);
    await user.click(screen.getByRole("button", { name: "Remover senha salva" }));
    await waitFor(() => expect(bridge.lastCall("credentials:delete")?.payload).toMatchObject({ id: "c1" }), { timeout: 3000 });
    await waitFor(() => expect(bridge.lastCall("hosts:upsert")?.payload).toMatchObject({ id: "h1", credentialId: undefined }), { timeout: 3000 });
  });

  it("adds and removes the optional Telnet port", async () => {
    render(<HostDetails isNew onClose={() => undefined} />);
    await user.type(addressInput(), "10.0.0.9");
    await flushSave();
    await user.click(screen.getByRole("button", { name: "Add Telnet" }));
    expect(screen.getByLabelText("Porta Telnet")).toHaveValue("23");
    await waitFor(() => expect((bridge.lastCall("hosts:upsert")?.payload as Record<string, unknown>).telnetPort).toBe(23), { timeout: 3000 });
    await user.click(screen.getByRole("button", { name: "Remover Telnet" }));
    await waitFor(() => expect((bridge.lastCall("hosts:upsert")?.payload as Record<string, unknown>).telnetPort).toBeUndefined(), { timeout: 3000 });
  });

  it("persists the typed password and opens the session on Connect", async () => {
    render(<HostDetails isNew onClose={() => undefined} />);
    await user.type(addressInput(), "10.0.0.9");
    await flushSave();
    await user.type(passwordInput(), "secreta");
    await user.click(connectButton());
    await waitFor(() => expect(bridge.state.credentials[0]?.hasPassphrase).toBe(true), { timeout: 3000 });
    await waitFor(() => expect(bridge.callsOf("terminal:open").length).toBe(1), { timeout: 3000 });
    const opened = bridge.lastCall("terminal:open")?.payload as Record<string, unknown>;
    expect(opened).toMatchObject({ kind: "ssh", hostId: bridge.state.hosts[0]?.id });
  });
});
