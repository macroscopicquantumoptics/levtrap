import type { PartKind } from "../model.ts";

export type IconName =
  | "menu"
  | "undo"
  | "redo"
  | "eye"
  | "help"
  | "book"
  | "sun"
  | "moon"
  | "plus"
  | "close"
  | "chevron"
  | "trash"
  | "copy"
  | "check"
  | "table"
  | "play"
  | "pause"
  | "pin"
  | "search"
  | "target"
  | "info"
  | "axes"
  | "tab-forces"
  | "tab-potential"
  | "tab-sweep"
  | "tab-spread"
  | "tab-design"
  | "tab-radiation"
  | "tab-heating"
  | "tab-spectrum"
  | "tab-wavefront"
  | "tab-stability"
  | "maximize"
  | "restore"
  | PartKind;

/** 16 px line icons, drawn here so the app ships no icon font. */
const PATHS: Record<IconName, string> = {
  "target": "M8 1.8v2.4M8 11.8v2.4M1.8 8h2.4M11.8 8h2.4M8 4.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7ZM8 7.4v1.2",
  "axes": "M3.5 12.5V3M3.5 12.5H13M3.5 12.5l6-6",
  "info": "M8 2.2a5.8 5.8 0 1 0 0 11.6A5.8 5.8 0 0 0 8 2.2ZM8 7.2v4M8 5h.01",
  "tab-forces": "M1.8 8h4.6M4.6 6 6.6 8l-2 2M14.2 8H9.6M11.4 6 9.4 8l2 2",
  "tab-potential": "M2 3c2.2 0 3 9 6 9s3.8-9 6-9",
  "tab-sweep": "M2.5 2.5v11h11M4.6 11.2C6.6 5 8.6 4.2 13 4.2",
  "tab-spread": "M8 3v10M6 3h4M6 13h4M4.5 8h7",
  "tab-design": "M2.5 4.5h11M2.5 11.5h11M6 3v3M10 10v3",
  "tab-radiation": "M8 8.6C5.4 7.8 3 6 3 3.2c2.8 0 5 2.4 5 5.4Zm0 0c2.6-.8 5-2.6 5-5.4-2.8 0-5 2.4-5 5.4Zm0 0v4.9",
  "tab-heating": "M7 2.5h2v7.3a2.4 2.4 0 1 1-2 0Z",
  "tab-spectrum": "M1.8 13h2.6C6.4 13 6.8 3 8 3s1.6 10 3.6 10h2.6",
  "tab-wavefront": "M2 8c1.4-3 2.6-3 4 0s2.6 3 4 0 2.6-3 4 0",
  "tab-stability": "M2.5 13 8 3l5.5 10ZM8 9.5h.01",

  menu: "M2.5 4.5h11M2.5 8h11M2.5 11.5h11",
  undo: "M6 3.5 3 6.5l3 3M3.2 6.5H9a4 4 0 0 1 0 8H6.5",
  redo: "M10 3.5l3 3-3 3M12.8 6.5H7a4 4 0 0 0 0 8h2.5",
  eye: "M1.5 8S4 3.5 8 3.5 14.5 8 14.5 8 12 12.5 8 12.5 1.5 8 1.5 8ZM8 6a2 2 0 1 0 0 4 2 2 0 0 0 0-4Z",
  book: "M8 4.2C6.8 3.3 5 3 2.5 3v9.5c2.5 0 4.3.3 5.5 1.2 1.2-.9 3-1.2 5.5-1.2V3C11 3 9.2 3.3 8 4.2ZM8 4.2v9.5",
  help: "M6.2 6.1a1.9 1.9 0 1 1 2.9 1.6c-.7.5-1.1.9-1.1 1.8M8 11.6v.4",
  sun: "M8 5a3 3 0 1 0 0 6 3 3 0 0 0 0-6ZM8 1.5v1.6M8 12.9v1.6M1.5 8h1.6M12.9 8h1.6M3.4 3.4l1.1 1.1M11.5 11.5l1.1 1.1M3.4 12.6l1.1-1.1M11.5 4.5l1.1-1.1",
  moon: "M13.5 9.6A5.8 5.8 0 0 1 6.4 2.5a5.8 5.8 0 1 0 7.1 7.1Z",
  plus: "M8 3v10M3 8h10",
  close: "M4 4l8 8M12 4l-8 8",
  chevron: "M4 6.5 8 10l4-3.5",
  trash: "M3 4.5h10M6.5 4.5V3h3v1.5M4.5 4.5l.6 8.5h5.8l.6-8.5M7 7v4M9 7v4",
  copy: "M6 6h7v7H6zM3 10V3h7",
  check: "M3.5 8.5l3 3 6-7",
  table: "M2.5 3.5h11v9h-11zM2.5 6.5h11M2.5 9.5h11M6.5 3.5v9",
  play: "M5 3.2v9.6L12.6 8Z",
  pause: "M5.5 3.5v9M10.5 3.5v9",
  pin: "M5.5 2.5h5M6.6 2.5 6.2 6.6 4 9h8L9.8 6.6 9.4 2.5M8 9v4.5",
  search: "M7 2.5a4.5 4.5 0 1 0 0 9 4.5 4.5 0 0 0 0-9ZM10.3 10.3l3.2 3.2",
  // the plots drawer to the window's full height and back (#199)
  maximize: "M9.5 2.5h4v4M13.5 2.5 9 7M6.5 13.5h-4v-4M2.5 13.5 7 9",
  restore: "M13.5 6.5h-4v-4M9.5 6.5 14 2M2.5 9.5h4v4M6.5 9.5 2 14",
  particle: "M8 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8Z",
  beam: "M1.8 4.2c4.2 0 4.6 2.6 6.2 2.6s2-2.6 6.2-2.6M1.8 11.8c4.2 0 4.6-2.6 6.2-2.6s2 2.6 6.2 2.6",
  lens: "M8 2c2 2.2 2 9.8 0 12-2-2.200-2-9.800 0-12Z",
  paul: "M2 4h12M2 12h12M3.500 7.200h9M3.500 8.800h9",
  gravity: "M8 2.500v10M4.500 9 8 12.500 11.500 9",
  cavity: "M3 3c-1.300 3-1.300 7 0 10M13 3c1.300 3 1.300 7 0 10M4.500 8h1M7.500 8h1M10.500 8h1",
  environment: "M4 4.500h.010M9 3.500h.010M12 7h.010M3 9.500h.010M7.500 8h.010M11 11.500h.010M6 12.500h.010",
};

const FILLED: Partial<Record<IconName, true>> = { particle: true, play: true };
const DOTTED: Partial<Record<IconName, true>> = { environment: true };

export function Icon({ name, size = 16 }: { name: IconName; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill={FILLED[name] ? "currentColor" : "none"}
      stroke="currentColor"
      strokeWidth={DOTTED[name] ? 2.2 : 1.5}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d={PATHS[name]} />
    </svg>
  );
}
