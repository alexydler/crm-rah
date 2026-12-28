import type { SVGProps } from "react";

const paths = {
  home: "M3 10.5 12 3l9 7.5M5 9v11h14V9M10 20v-6h4v6",
  arrow: "M4 12h16m-6-6 6 6-6 6",
  back: "M20 12H4m6-6-6 6 6 6",
  draft: "M5 3h10l4 4v14H5zM14 3v5h5M8 12h8m-8 4h8",
  palette: "M12 3a9 9 0 1 0 0 18h1a2 2 0 0 0 1-3.7 1.4 1.4 0 0 1 .8-2.6h3.5A2.7 2.7 0 0 0 21 12a9 9 0 0 0-9-9ZM7 11h.01M9 7.5h.01m4-1h.01m4 2h.01",
  people: "M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M16 4a4 4 0 0 1 0 8m6 9v-2a4 4 0 0 0-3-3.9M13 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z",
  lock: "M6 10h12v11H6zM8 10V7a4 4 0 0 1 8 0v3m-4 4v3",
  calendar: "M4 6h16v15H4zM4 10h16M8 3v6m8-6v6m-8 5h2m4 0h2m-8 3h2",
  more: "M5 12h.01m7 0h.01m7 0h.01",
  plus: "M12 5v14M5 12h14",
  image: "M4 4h16v16H4zM4 17l5-5 4 4 3-3 4 4M15 8h.01",
} as const;

export function MesaIcon({ name, ...props }: SVGProps<SVGSVGElement> & { name: keyof typeof paths }) {
  return <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor"
    strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}>
    <path d={paths[name]} />
  </svg>;
}
