import { useEffect, useState, type ReactNode } from "react";
import { actions } from "../actions";
import { Icon } from "../icons/Icon";
import type { SerialFlowControl, SerialOpenOptions } from "../../../shared/types";

const BAUD_RATES = [300, 1200, 2400, 4800, 9600, 19200, 38400, 57600, 115200, 230400];

/** Outlined select with the label inside the border (Termius "Baud rate" field). */
function Field({ label, value, children, onChange, placeholder }: { label: string; value: string; children: ReactNode; onChange: (v: string) => void; placeholder?: boolean }) {
  return (
    <label className="relative block">
      {!placeholder && <span className="absolute -top-2 left-2.5 bg-content px-1 text-[11px] leading-4 text-fg-secondary">{label}</span>}
      <select
        aria-label={label}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={`h-[35px] w-full appearance-none rounded-lg border border-border-empty bg-transparent pr-9 pl-2.5 text-sm outline-none focus:border-accent-ring [&>option]:bg-surface [&>option]:text-fg ${
          placeholder ? "text-fg-secondary" : "font-semibold text-fg"
        }`}
      >
        {children}
      </select>
      <Icon name="chevron-down" size={16} className="pointer-events-none absolute top-[10px] right-2.5 text-fg-secondary" />
    </label>
  );
}

/**
 * Serial tab before connecting: port + baud rate (+ advanced) form, as in Termius.
 * The port list comes from the backend (serialport). Connect opens the real
 * serial session; on success the tab becomes a terminal.
 */
export function SerialView({ sessionId }: { sessionId: string }) {
  const [ports, setPorts] = useState<string[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [s, setS] = useState<Required<SerialOpenOptions>>({ path: "", baudRate: 9600, dataBits: 8, parity: "none", stopBits: 1, flowControl: "none" });
  const [advanced, setAdvanced] = useState(false);
  const up = (p: Partial<SerialOpenOptions>) => setS((x) => ({ ...x, ...p }));

  useEffect(() => {
    let alive = true;
    void actions.listSerialPorts().then((list) => {
      if (!alive) return;
      setPorts(list);
      setLoaded(true);
    });
    return () => {
      alive = false;
    };
  }, []);

  return (
    <div className="flex flex-1 justify-center overflow-y-auto bg-content pt-[91px]">
      <div className="flex w-[396px] flex-col">
        <div className="flex items-center gap-4">
          <span className="flex h-10 w-10 items-center justify-center rounded-[10px] bg-input">
            <Icon name="serial" size={22} />
          </span>
          <span className="text-sm font-semibold">Serial</span>
        </div>

        {/* stepper: settings → terminal */}
        <div className="mt-[34px] flex items-center px-2">
          <span className="flex h-[22px] w-[22px] items-center justify-center rounded-full bg-accent-ring" title="Configuração">
            <Icon name="gear" size={14} />
          </span>
          <span className="h-[3px] flex-1 bg-input" />
          <span className="flex h-[22px] w-[22px] items-center justify-center rounded-full bg-input text-fg-secondary" title="Terminal">
            <Icon name="prompt" size={13} />
          </span>
        </div>

        <div className="mt-[47px] flex flex-col gap-5">
          <Field label="Serial Port" value={s.path} placeholder={!s.path} onChange={(path) => up({ path })}>
            <option value="" disabled>
              {loaded && !ports.length ? "Nenhuma porta encontrada" : "Serial Port"}
            </option>
            {ports.map((p) => (
              <option key={p}>{p}</option>
            ))}
          </Field>
          <Field label="Baud rate" value={String(s.baudRate)} onChange={(v) => up({ baudRate: Number(v) })}>
            {BAUD_RATES.map((b) => (
              <option key={b}>{b}</option>
            ))}
          </Field>

          <div className="rounded-[10px] bg-input">
            <button onClick={() => setAdvanced((a) => !a)} aria-expanded={advanced} className="flex h-[37px] w-full items-center justify-between px-2.5 text-sm font-semibold">
              Advanced
              <Icon name={advanced ? "chevron-down" : "chevron-right"} size={16} />
            </button>
            {advanced && (
              <div className="grid grid-cols-2 gap-x-3 gap-y-5 px-2.5 pt-3 pb-3 [&_.bg-content]:bg-input">
                <Field label="Data bits" value={String(s.dataBits)} onChange={(v) => up({ dataBits: Number(v) as SerialOpenOptions["dataBits"] })}>
                  {[5, 6, 7, 8].map((b) => (
                    <option key={b}>{b}</option>
                  ))}
                </Field>
                <Field label="Parity" value={s.parity} onChange={(v) => up({ parity: v as SerialOpenOptions["parity"] })}>
                  <option value="none">None</option>
                  <option value="even">Even</option>
                  <option value="odd">Odd</option>
                </Field>
                <Field label="Stop bits" value={String(s.stopBits)} onChange={(v) => up({ stopBits: Number(v) as SerialOpenOptions["stopBits"] })}>
                  <option>1</option>
                  <option>2</option>
                </Field>
                <Field label="Flow control" value={s.flowControl} onChange={(v) => up({ flowControl: v as SerialFlowControl })}>
                  <option value="none">None</option>
                  <option value="hardware">RTS/CTS</option>
                  <option value="software">XON/XOFF</option>
                </Field>
              </div>
            )}
          </div>
        </div>

        <div className="mt-[30px] flex justify-between">
          <button onClick={() => actions.closeTab(sessionId)} className="h-9 rounded-lg bg-input px-4 text-sm font-semibold hover:bg-button">
            Close
          </button>
          <button
            disabled={!s.path}
            onClick={() => void actions.connectSerial(s)}
            className="h-9 rounded-lg px-4 text-sm font-semibold disabled:bg-button-muted disabled:text-fg-muted enabled:bg-accent enabled:hover:bg-accent-hover"
          >
            Connect
          </button>
        </div>
      </div>
    </div>
  );
}
