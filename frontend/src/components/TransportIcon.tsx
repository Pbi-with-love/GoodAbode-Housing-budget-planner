import type { SVGProps } from "react";
import type { TransportMode } from "../types/transport";

// Small inline icons for the three supported transport modes, drawn as stroke
// glyphs so they inherit the surrounding text colour. Kept dependency-free.
const base: SVGProps<SVGSVGElement> = {
  width: 16,
  height: 16,
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 2,
  strokeLinecap: "round",
  strokeLinejoin: "round",
  "aria-hidden": true,
};

function TransportIcon({ mode }: { mode: TransportMode }) {
  if (mode === "walk") {
    return (
      <svg {...base}>
        <circle cx="12" cy="4.5" r="2" />
        <path d="M12 6.5V11" />
        <path d="M12 8.5 9.5 11" />
        <path d="M12 8.5 14.5 11" />
        <path d="M12 11 9.5 20" />
        <path d="M12 11 14.5 20" />
      </svg>
    );
  }

  if (mode === "tram") {
    return (
      <svg {...base}>
        <rect x="3" y="6" width="18" height="10" rx="2" />
        <path d="M3 11h18" />
        <circle cx="7.5" cy="18.5" r="1.5" />
        <circle cx="16.5" cy="18.5" r="1.5" />
        <path d="M9 6 11 2l2 4" />
      </svg>
    );
  }

  return (
    <svg {...base}>
      <rect x="3" y="5" width="18" height="12" rx="2" />
      <path d="M3 11h18" />
      <circle cx="7.5" cy="19.5" r="1.5" />
      <circle cx="16.5" cy="19.5" r="1.5" />
    </svg>
  );
}

export default TransportIcon;
