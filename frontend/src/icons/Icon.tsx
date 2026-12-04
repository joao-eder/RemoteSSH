/**
 * Icon set used across the app. Same 24×24 paths as the "Icon/*" components in
 * design/remoteATP.figcraft. Colour follows `currentColor`, so set it with a
 * text-* class on the icon or its parent.
 */
type Part = { d: string; mode: "stroke" | "fill"; width?: number; evenOdd?: boolean };

const ICONS = {
  menu: [{ d: "M4 7h16M4 12h16M4 17h16", mode: "stroke", width: 2 }],
  "chevron-down": [{ d: "M7 10l5 5 5-5", mode: "stroke", width: 2.4 }],
  "chevron-right": [{ d: "M10 7l5 5-5 5", mode: "stroke", width: 1.6 }],
  plus: [{ d: "M12 5v14M5 12h14", mode: "stroke", width: 2 }],
  bell: [{ d: "M6.5 16.5v-5a5.5 5.5 0 0 1 11 0v5l1.5 1.5h-14z M10 20.5h4", mode: "stroke", width: 1.6 }],
  "win-minimize": [{ d: "M6 12h12", mode: "stroke", width: 1.3 }],
  "win-restore": [{ d: "M7 9h9v9H7z M10 6h8v8", mode: "stroke", width: 1.3 }],
  "win-close": [{ d: "M6.5 6.5l11 11M17.5 6.5l-11 11", mode: "stroke", width: 1.3 }],
  folder: [{ d: "M3 6.5A1.5 1.5 0 0 1 4.5 5h5l2 2h8A1.5 1.5 0 0 1 21 8.5v9a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 17.5z", mode: "fill" }],
  file: [{ d: "M6 2.5h8l5 5V21.5H6z M13.5 3v5h5 M8.5 12.5h7 M8.5 15.5h7 M8.5 18.5h4.5", mode: "stroke", width: 1.5 }],
  "file-import": [{ d: "M12 3v11 M7.5 9.5L12 14l4.5-4.5 M4 15v4.5h16V15", mode: "stroke", width: 1.8 }],
  "file-export": [{ d: "M12 14V3 M7.5 7.5L12 3l4.5 4.5 M4 15v4.5h16V15", mode: "stroke", width: 1.8 }],
  save: [{ d: "M5 4h11.5L20 7.5V20H4V5a1 1 0 0 1 1-1z M8 4v5h7V4 M7.5 13.5h9V20h-9z", mode: "stroke", width: 1.6 }],
  server: [{ d: "M5 4h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z M6 9h2.6v2.6H6z M10.7 9h2.6v2.6h-2.6z M15.4 9H18v2.6h-2.6z M6 13.6h2.6v2.6H6z M10.7 13.6h2.6v2.6h-2.6z M15.4 13.6H18v2.6h-2.6z", mode: "fill", evenOdd: true }],
  group: [{ d: "M4 4h8v8H4z M14 4h6v6h-6z M4 14h6v6H4z M12 12h8v8h-8z", mode: "fill" }],
  key: [{ d: "M12 2.5a4.5 4.5 0 0 1 1.5 8.74V20L12 21.5 10.5 20v-1.5l1-1-1-1v-1l1-1-1-1v-3.26A4.5 4.5 0 0 1 12 2.5z M12 5a1.5 1.5 0 1 0 0 3 1.5 1.5 0 1 0 0-3z", mode: "fill", evenOdd: true }],
  forward: [{ d: "M14 5.5l7 6.5-7 6.5v-4H9.5L5 19H2.5l4.5-8H14z", mode: "fill" }],
  braces: [{ d: "M9 4.5c-1.7 0-2.5.8-2.5 2.5v2.5c0 1.3-.8 2.5-2.2 2.5 1.4 0 2.2 1.2 2.2 2.5V17c0 1.7.8 2.5 2.5 2.5 M15 4.5c1.7 0 2.5.8 2.5 2.5v2.5c0 1.3.8 2.5 2.2 2.5-1.4 0-2.2 1.2-2.2 2.5V17c0 1.7-.8 2.5-2.5 2.5", mode: "stroke", width: 2 }],
  fingerprint: [{ d: "M6.2 6.8A8 8 0 0 1 17.8 6.8 M4.5 12a7.5 7.5 0 0 1 15 0v2 M7.5 19.5c-.4-1.3-.5-2.6-.5-4V12a5 5 0 0 1 10 0v2.5c0 1.8-.3 3.5-.8 5 M12 12v3.5c0 1.8-.4 3.4-1 5 M14.5 15.5c0 1.6-.2 3-.6 4.5", mode: "stroke", width: 1.7 }],
  clock: [{ d: "M12 3a9 9 0 1 1 0 18 9 9 0 1 1 0-18z M11 7h2v4.6l3.2 1.9-1 1.7L11 12.7z", mode: "fill", evenOdd: true }],
  terminal: [{ d: "M4 4h16a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1z M6.5 11.2l1.1-1.1 3 3-3 3-1.1-1.1 1.9-1.9z M11.5 15.5h5V17h-5z", mode: "fill", evenOdd: true }],
  serial: [{ d: "M3 7h18v4.5L17.5 17h-11L3 11.5z M7 9.5h2v2H7z M11 9.5h2v2h-2z M15 9.5h2v2h-2z M9 12.8h2v2H9z M13 12.8h2v2h-2z", mode: "fill", evenOdd: true }],
  grid: [{ d: "M4 4h7v7H4z M13 4h7v7h-7z M4 13h7v7H4z M13 13h7v7h-7z", mode: "fill" }],
  tag: [{ d: "M3 4.5A1.5 1.5 0 0 1 4.5 3h7.4l9.1 9.1-8.9 8.9L3 11.9z M7.5 6a1.5 1.5 0 1 0 0 3 1.5 1.5 0 1 0 0-3z", mode: "fill", evenOdd: true }],
  list: [{ d: "M4 4h16v16H4z M5.5 8h13v10.5h-13z M7 10h2v2H7z M11 10h2v2h-2z M15 10h2v2h-2z M7 14h2v2H7z M11 14h2v2h-2z M15 14h2v2h-2z", mode: "fill", evenOdd: true }],
  search: [{ d: "M10.5 4.5a6 6 0 1 1 0 12 6 6 0 1 1 0-12z M15 15l5 5", mode: "stroke", width: 2.2 }],
  certificate: [{ d: "M6 3h8l5 5v13H6z M10 11a2.5 2.5 0 1 0 5 0 2.5 2.5 0 1 0-5 0z M10.5 15h4v4l-2-1.2-2 1.2z", mode: "fill", evenOdd: true }],
  hello: [{ d: "M8 8.5v1.5 M16 8.5v1.5 M6.5 13.5c1.4 2 3.3 3 5.5 3s4.1-1 5.5-3", mode: "stroke", width: 2 }],
  fido: [{ d: "M2 8.5h12v7H2z M14 10h6.5a1 1 0 0 1 1 1v2a1 1 0 0 1-1 1H14z M16.5 11.3H18v1.4h-1.5z M19 11.3h1.5v1.4H19z", mode: "fill", evenOdd: true }],
  bookmark: [{ d: "M7.5 4.5h9v15L12 16.5l-4.5 3z", mode: "stroke", width: 1.8 }],
  "bookmark-filled": [{ d: "M7.5 4.5h9v15L12 16.5l-4.5 3z", mode: "fill" }],
  sort: [{ d: "M5 7h7 M5 12h5 M5 17h3 M17 6v12 M14 15l3 3 3-3", mode: "stroke", width: 1.8 }],
  person: [{ d: "M12 6a3.5 3.5 0 1 1 0 7 3.5 3.5 0 1 1 0-7z M5 19.5c.8-3 3.6-5 7-5s6.2 2 7 5z", mode: "fill" }],
  ring: [
    { d: "M12 6.5a5.5 5.5 0 1 1 0 11 5.5 5.5 0 1 1 0-11z", mode: "stroke", width: 2 },
    { d: "M12 3.6a1.9 1.9 0 1 1 0 3.8 1.9 1.9 0 1 1 0-3.8z M5.1 15.4a1.9 1.9 0 1 1 3.3-1.9 1.9 1.9 0 1 1-3.3 1.9z M18.9 15.4a1.9 1.9 0 1 0-3.3-1.9 1.9 1.9 0 1 0 3.3 1.9z", mode: "fill" },
  ],
  swirl: [{ d: "M14.5 16.5A5 5 0 1 1 17 12c0 2-1.5 3.2-3 3.2s-2.6-1.1-2.6-2.4 1-2.1 2-2", mode: "stroke", width: 1.9 }],
} satisfies Record<string, Part[]>;

export type IconName = keyof typeof ICONS;

type Props = { name: IconName; size?: number; className?: string; title?: string };

export function Icon({ name, size = 16, className, title }: Props) {
  const parts: Part[] = ICONS[name];
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      className={className}
      aria-hidden={title ? undefined : true}
      role={title ? "img" : undefined}
      style={{ flexShrink: 0 }}
    >
      {title && <title>{title}</title>}
      {parts.map((p, i) =>
        p.mode === "stroke" ? (
          <path key={i} d={p.d} fill="none" stroke="currentColor" strokeWidth={p.width} strokeLinecap="round" strokeLinejoin="round" />
        ) : (
          <path key={i} d={p.d} fill="currentColor" fillRule={p.evenOdd ? "evenodd" : "nonzero"} />
        ),
      )}
    </svg>
  );
}
