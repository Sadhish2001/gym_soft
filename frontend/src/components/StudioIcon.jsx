import React from 'react';

const ICON_PATHS = {
  x: 'M6 6l12 12M6 18 18 6',
  menu: 'M3 6h18M3 12h18M3 18h18',
  plus: 'M12 4v16M4 12h16',
  grid: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
  users:
    'M15 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M12.5 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0M16 3.4a4 4 0 0 1 0 7.3M18 15.2q4 1 4 5.8',
  layers: 'M2 7l10-5 10 5-10 5zM2 12l10 5 10-5M2 17l10 5 10-5',
  clock: 'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0M12 6v6l4 2',
  card: 'M4 5h16q2 0 2 2v10q0 2-2 2H4q-2 0-2-2V7q0-2 2-2M2 10h20M6 15h4',
  chat: 'M21.6 11.7a9.6 9.6 0 0 1-14 8.6L2 22l1.6-5.5A9.6 9.6 0 1 1 21.6 11.7M8 7q-2 2 2 6t6.8 2l-2.6-2-1.3.8-3-3L10 9z',
  shield: 'M12 2c3 2 6 3 8 3v7Q20 18 12 22 4 18 4 12V5q4-1 8-3zM9 12l2 2 4-4',
  cal: 'M5 5h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2M7 3v4M17 3v4M3 10h18M7 14h2M12 14h2M7 17h2',
  bell: 'M5 10a7 7 0 0 1 14 0q0 5 2 7H3q2-2 2-7M10 20q2 3 4 0M12 3V2',
  scan: 'M3 8V5q0-2 2-2h3M16 3h3q2 0 2 2v3M3 16v3q0 2 2 2h3M16 21h3q2 0 2-2v-3M2 12h20M8 8h8M8 16h8',
  search: 'M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 0 1 15 0M16 16l5 5',
  wallet: 'M19 8V5q0-2-2-2L5 5Q3 5 3 8v10q0 2 2 2h14q2 0 2-2V9q0-1-2-1H3M21 12h-5a2 2 0 0 0 0 4h5',
  activity: 'M2 12h5l3-9 4 18 3-9h5',
  warn: 'M10.2 4a2 2 0 0 1 3.6 0l8 14q1.2 3-1.8 3H4q-3 0-1.8-3zM12 9v4M12 17v.1',
  cash: 'M2 5h20v14H2zM15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0M5 12h.1M19 12h.1',
  rupee: 'M5 4h14M5 9h14M7 4c9 0 9 10 0 10l8 7',
  check: 'M4 12l5 5L20 6',
  logout: 'M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9',
  photo: 'M4 4h16q1 0 1 1v14q0 1-1 1H4q-1 0-1-1V5q0-1 1-1M3 17l6-6 4 4 3-3 5 5M17 8a1.5 1.5 0 1 1-3 0 1.5 1.5 0 0 1 3 0',
  weight: 'M2 10v4M5 7v10M8 5v14M8 12h8M16 5v14M19 7v10M22 10v4',
  save: 'M4 3h12l5 5v12q0 1-1 1H4q-1 0-1-1V4q0-1 1-1M7 3v6h9V3M7 21v-8h10v8',
  edit: 'M14 5l4 4M5 14l-1 5 5-1L21 6 17 2zM20 13v6q0 2-2 2H5q-3 0-3-3V6q0-2 2-2h6',
  trash: 'M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7M14 10v7',
  listCheck: 'M3 6l2 2 3-4M11 6h10M3 13l2 2 3-4M11 13h10M3 20l2 2 3-4M11 20h10',
  bars: 'M3 3v18h18M8 16v-5M13 16V5M18 16V8',
  finger: 'M5 5A10 10 0 0 1 22 12M3 8Q2 10 2 14M5 18q1-2 1-6a6 6 0 0 1 12 0q0 4 1 6M8 20q2-3 2-8a2 2 0 0 1 4 0q0 5 2 8M12 17l-1 5',
  renew: 'M21 10a9 9 0 1 0-2 8M21 4v6h-6',
  in: 'M9 7l5 5-5 5M14 12H2M13 3h6q2 0 2 2v14q0 2-2 2h-6',
  out: 'M15 7l5 5-5 5M20 12H9M11 3H5q-2 0-2 2v14q0 2 2 2h6',
  download: 'M12 3v12M7 10l5 5 5-5M3 15v4q0 2 2 2h14q2 0 2-2v-4',
  bill: 'M4 2h16v20l-3-2-3 2-2-2-2 2-3-2-3 2zM8 8h8M8 12h8M8 16h5',
  printer: 'M6 9V3h12v6M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2M6 14h12v7H6z',
  ok: 'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0M8 12l3 3 5-6',
};

export default function StudioIcon({ name, size = 20, className, strokeWidth = 1.75 }) {
  const d = ICON_PATHS[name];
  if (!d) return null;
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      className={className}
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      style={{ flexShrink: 0, display: 'block' }}
    >
      <path d={d} />
    </svg>
  );
}
