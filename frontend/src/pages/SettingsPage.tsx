import { useState, type FormEvent } from "react";
import { actions } from "../actions";
import { FormButtons, FormError, Field, inputClass } from "../components/Modal";
import { mutate, useAppState } from "../data/appStore";
import { SectionTitle } from "../components/Content";
import { TERMINAL_FONTS, terminalSettings, useTerminalSettings } from "../data/terminalSettings";
import { toast } from "../components/Toast";

export function SettingsPage() {
  const { state } = useAppState();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const terminal = useTerminalSettings();

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setBusy(true);
    setError("");
    try {
      await mutate("settings:update", {
        logSessions: data.get("logSessions") === "on",
        confirmOnClose: data.get("confirmOnClose") === "on",
      });
      toast("Configurações salvas.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto max-w-3xl px-8 py-7">
        <button onClick={actions.backToLibrary} className="mb-5 text-xs text-fg-secondary hover:text-fg">← Back to Hosts</button>
        <h1 className="text-xl font-semibold">Settings</h1>
        <p className="mt-1 text-sm text-fg-secondary">Preferências locais. Nenhuma configuração é enviada para servidores do RemoteSSH.</p>

        {/* Terminal appearance — same source of truth as the terminal side panel (localStorage).
            Applies live to open terminals; scrollback applies to tabs opened from now on. */}
        <section className="mt-8 flex flex-col gap-4">
          <SectionTitle>Terminal</SectionTitle>
          <div className="grid grid-cols-2 gap-4">
            <Field label="Font family">
              <select
                aria-label="Font family"
                value={terminal.fontFamily}
                onChange={(e) => terminalSettings.set({ fontFamily: e.target.value })}
                className={inputClass}
              >
                {TERMINAL_FONTS.map((font) => (
                  <option key={font} value={font}>{font}</option>
                ))}
              </select>
            </Field>
            <Field label="Font size">
              <input
                aria-label="Font size"
                type="number"
                min={10}
                max={24}
                value={terminal.fontSize}
                onChange={(e) => {
                  const size = Number(e.target.value);
                  if (Number.isFinite(size)) terminalSettings.set({ fontSize: size });
                }}
                className={inputClass}
              />
            </Field>
            <Field label="Scrollback lines">
              <input
                aria-label="Scrollback lines"
                type="number"
                min={100}
                max={100000}
                value={terminal.scrollback}
                onChange={(e) => {
                  const lines = Number(e.target.value);
                  if (Number.isFinite(lines)) terminalSettings.set({ scrollback: lines });
                }}
                className={inputClass}
              />
            </Field>
          </div>
          <p className="text-xs leading-5 text-fg-secondary">Tema, fonte e tamanho também ficam no painel do terminal. O scrollback vale para as próximas abas.</p>
        </section>

        <form onSubmit={submit} className="mt-8 flex flex-col gap-8">
          <section className="flex flex-col gap-3">
            <SectionTitle>Privacy &amp; sessions</SectionTitle>
            <label className="flex items-center gap-3 text-sm">
              <input name="logSessions" type="checkbox" defaultChecked={state.settings.logSessions} />Record local terminal session logs
            </label>
            <label className="flex items-center gap-3 text-sm">
              <input name="confirmOnClose" type="checkbox" defaultChecked={state.settings.confirmOnClose} />Confirm before closing active sessions
            </label>
          </section>
          <section className="flex flex-col gap-3">
            <SectionTitle>Hosts file</SectionTitle>
            <p className="text-xs leading-5 text-fg-secondary">O CSV contém somente configuração de hosts. Senhas e chaves privadas nunca são exportadas.</p>
            <div className="flex gap-2">
              <button type="button" onClick={() => void actions.importHostsCsv()} className="rounded-lg bg-button px-4 py-2 text-sm">Import CSV</button>
              <button type="button" onClick={() => void actions.exportHostsCsv()} className="rounded-lg bg-button px-4 py-2 text-sm">Export CSV</button>
            </div>
          </section>
          <FormError>{error}</FormError>
          <FormButtons onCancel={actions.backToLibrary} busy={busy} />
        </form>
      </div>
    </div>
  );
}
