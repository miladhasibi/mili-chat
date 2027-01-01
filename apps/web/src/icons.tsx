const paths = {
  bell: "M5.5 10a6.5 6.5 0 0 1 13 0q0 4 2.5 7H3q2.5-3 2.5-7ZM10 20a2.3 2.3 0 0 0 4 0M12 2v1.5",
  bellOff:
    "M3 3l18 18M9 4.2a6.5 6.5 0 0 1 9.5 5.8q0 2 .7 3.8M6 7.5A7 7 0 0 0 5.5 10q0 4-2.5 7h14M10 20a2.3 2.3 0 0 0 4 0",
  more: "M5 12h.1m6.9 0h.1m6.9 0h.1",
  users:
    "M14 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM2 21v-1a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v1M17 4a4 4 0 0 1 0 8m2 3a5 5 0 0 1 3 5v1",
  mail: "M4 5h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2ZM3 6l9 7 9-7",
  storage: "M21 6a9 3 0 1 1-18 0 9 3 0 1 1 18 0ZM3 6v12a9 3 0 0 0 18 0V6M3 12a9 3 0 0 0 18 0",
  shield: "M12 2l8 3v6q0 7-8 11-8-4-8-11V5ZM8.5 12l2.5 2.5 5-5",
  eye: "M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12ZM15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0Z",
  eyeOff:
    "M3 3l18 18M10 5.2Q11 5 12 5c6.5 0 10 7 10 7s-.9 1.8-2.7 3.6M6.3 6.3C3.5 8.3 2 12 2 12s3.5 7 10 7q3.1 0 5.7-1.3M9.9 9.9a3 3 0 0 0 4.2 4.2",
  sun: "M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0ZM12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.4 1.4m11.2 11.2L19 19M5 19l1.4-1.4M17.6 6.4 19 5",
  monitor: "M4 4h16a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2ZM12 17v4m-4 0h8",
  moon: "M21 13A9 9 0 0 1 11 3a9 9 0 1 0 10 10Z",
  send: "M21 3 3 10l7 3 3 8 8-18ZM10 13l11-10",
  exit: "M10 4H4v16h6M9 12h12m-5-5 5 5-5 5",
  search: "M18 10a8 8 0 1 1-16 0 8 8 0 1 1 16 0Zm-2 6 6 6",
  back: "m9 5 7 7-7 7",
  close: "m6 6 12 12M6 18 18 6",
  reply: "M9 5 3 11l6 6v-4q8-1 12 6Q21 8 9 9Z",
  chat: "M21 11a9 9 0 0 1-9 9H3l1.5-4A9 9 0 1 1 21 11ZM8 10h8m-8 4h4",
  smile: "M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0ZM8 14q4 5 8 0M9 9v1m6-1v1",
  paperclip: "m21 11-9 9A6 6 0 1 1 3.5 11.5l9-9a4 4 0 1 1 5.7 5.7l-9 9a2 2 0 0 1-2.8-2.8L15 6",
  mic: "M9 5a3 3 0 0 1 6 0v7a3 3 0 0 1-6 0ZM5 11a7 7 0 1 0 14 0m-7 7v4",
  stop: "M6 6h12v12H6z",
  check: "m4 12 5 5L20 6",
  checks: "m2 12 5 5L18 6m-6 10 2 2L23 8",
  clock: "M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0ZM12 6v6l4 2",
};
export function Icon({ name }: { name: keyof typeof paths }) {
  return (
    <svg
      width="22"
      height="22"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.85"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={paths[name]} />
    </svg>
  );
}
