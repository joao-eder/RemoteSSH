/** Terminal appearance (Themes panel): colour theme, font family and size. Shared by every terminal tab. */
import { useSyncExternalStore } from "react";

const STORAGE_KEY = "remotessh.terminalSettings";

export type TerminalTheme = {
  id: string;
  name: string;
  kind: "dark" | "light";
  background: string;
  foreground: string;
  /** prompt / highlighted text, also the coloured bars of the preview */
  accent: string;
  cursor: string;
};

export const TERMINAL_THEMES: TerminalTheme[] = [
  // the app's own themes use the brand palette (#143022 / #317039 / #F8EDD9)
  { id: "ratp-dark", name: "remoteATP Dark", kind: "dark", background: "#151716", foreground: "#e6e8e6", accent: "#7bc48a", cursor: "#f8edd9" },
  { id: "ratp-light", name: "remoteATP Light", kind: "light", background: "#f8edd9", foreground: "#143022", accent: "#317039", cursor: "#143022" },
  { id: "flexoki-dark", name: "Flexoki Dark", kind: "dark", background: "#100f0f", foreground: "#cecdc3", accent: "#879a39", cursor: "#cecdc3" },
  { id: "flexoki-light", name: "Flexoki Light", kind: "light", background: "#fffcf0", foreground: "#100f0f", accent: "#66800b", cursor: "#100f0f" },
  { id: "kanagawa-wave", name: "Kanagawa Wave", kind: "dark", background: "#1f1f28", foreground: "#dcd7ba", accent: "#98bb6c", cursor: "#c8c093" },
  { id: "kanagawa-dragon", name: "Kanagawa Dragon", kind: "dark", background: "#181616", foreground: "#c5c9c5", accent: "#8a9a7b", cursor: "#c8c093" },
  { id: "kanagawa-lotus", name: "Kanagawa Lotus", kind: "light", background: "#f2ecbc", foreground: "#545464", accent: "#6f894e", cursor: "#43436c" },
  { id: "hacker-blue", name: "Hacker Blue", kind: "dark", background: "#0b1220", foreground: "#7fb7ff", accent: "#3d8bff", cursor: "#7fb7ff" },
  { id: "hacker-green", name: "Hacker Green", kind: "dark", background: "#0a140a", foreground: "#39ff14", accent: "#2bd40f", cursor: "#39ff14" },
  { id: "hacker-red", name: "Hacker Red", kind: "dark", background: "#160a0a", foreground: "#ff6b6b", accent: "#ff3b3b", cursor: "#ff6b6b" },
];

export const TERMINAL_FONTS = ["DejaVu Sans Mono", "Liberation Mono", "Cascadia Mono", "Consolas", "Courier New", "monospace"];

type State = { themeId: string; fontFamily: string; fontSize: number; scrollback: number };
const DEFAULTS: State = { themeId: "ratp-dark", fontFamily: TERMINAL_FONTS[0], fontSize: 14, scrollback: 10_000 };
let state: State = loadState();
const listeners = new Set<() => void>();

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

/** Turns anything read back from storage into a valid state (never throws). */
export function sanitizeState(parsed: Partial<State>): State {
  const fontSize = Number(parsed.fontSize);
  const scrollback = Number(parsed.scrollback);
  return {
    themeId: TERMINAL_THEMES.some((t) => t.id === parsed.themeId) ? parsed.themeId! : DEFAULTS.themeId,
    fontFamily: typeof parsed.fontFamily === "string" && parsed.fontFamily ? parsed.fontFamily : DEFAULTS.fontFamily,
    fontSize: Number.isInteger(fontSize) ? clamp(fontSize, 10, 24) : DEFAULTS.fontSize,
    scrollback: Number.isInteger(scrollback) ? clamp(scrollback, 100, 100_000) : DEFAULTS.scrollback,
  };
}

function loadState(): State {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULTS;
    return sanitizeState(JSON.parse(raw) as Partial<State>);
  } catch {
    return DEFAULTS;
  }
}

export const terminalSettings = {
  get: () => state,
  subscribe(l: () => void) {
    listeners.add(l);
    return () => listeners.delete(l);
  },
  set(p: Partial<State>) {
    const next = { ...state, ...p };
    next.fontSize = clamp(Math.round(next.fontSize), 10, 24);
    next.scrollback = clamp(Math.round(next.scrollback), 100, 100_000);
    state = next;
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      /* storage unavailable: settings stay for this session only */
    }
    listeners.forEach((l) => l());
  },
};

export function useTerminalSettings() {
  const s = useSyncExternalStore(terminalSettings.subscribe, terminalSettings.get);
  return { ...s, theme: TERMINAL_THEMES.find((t) => t.id === s.themeId) ?? TERMINAL_THEMES[0] };
}
