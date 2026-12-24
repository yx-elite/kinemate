import type { Zone } from "@kinemate/schema";
import { t } from "@kinemate/words";
import type { ReactNode } from "react";

/** Lines in the text colour, and shapes filled with a faint wash of it, so a picture reads in both themes. */
const INK = { fill: "currentColor", fillOpacity: 0.08, stroke: "currentColor", strokeLinejoin: "round" } as const;

const ROLLERS = Array.from({ length: 7 }, (_, at) => 24 + at * 12.5);

/**
 * Any machine, seen from above: a conveyor with a roller bed on each side and a motor above and
 * below. It stands in for the real machine on the factory's plan, so the plan keeps its size
 * however big the machine is. Its frame is as wide on both sides of the body, so the body sits in
 * the middle.
 */
export function MachinePicture({ className }: { className?: string }) {
  return (
    <svg viewBox="8 17 332 175" aria-hidden className={className}>
      <defs>
        <g id="km-plan-bed">
          <rect x="29" y="60" width="16" height="5" rx="1" />
          <rect x="29" y="145" width="16" height="5" rx="1" />
          <rect x="19" y="65" width="93" height="8" rx="1.5" />
          <rect x="19" y="137" width="93" height="8" rx="1.5" />
          {ROLLERS.map((x) => (
            <rect key={x} x={x} y="74" width="6" height="62" rx="3" />
          ))}
        </g>
      </defs>
      <g {...INK} strokeWidth="2">
        <use href="#km-plan-bed" />
        <use href="#km-plan-bed" transform="matrix(-1 0 0 1 348 0)" />
        <rect x="131" y="39" width="9" height="5" rx="1" />
        <rect x="157" y="39" width="9" height="5" rx="1" />
        <rect x="124" y="44" width="50" height="13" rx="1.5" />
        <rect x="125" y="152" width="49" height="10" rx="1.5" />
        <rect x="112" y="57" width="124" height="95" rx="2" />
        <rect x="121" y="65" width="106" height="80" rx="1" fillOpacity="0.05" />
        <rect x="198" y="50" width="24" height="7" rx="1" />
        <rect x="207" y="19" width="12" height="4" rx="1" />
        <rect x="190" y="23" width="42" height="28" rx="7" />
        <rect x="232" y="31" width="5" height="12" rx="1.5" />
        <path d="M198 26v22M204 26v22M210 26v22M216 26v22M222 26v22" fill="none" strokeWidth="1.5" />
        <rect x="204" y="152" width="22" height="5" rx="1" />
        <rect x="202" y="157" width="27" height="31" rx="6" />
        <rect x="229" y="166" width="4" height="10" rx="1.5" />
        <path d="M208 160v24M214 160v24M220 160v24" fill="none" strokeWidth="1.5" />
      </g>
      <text x="174" y="111" textAnchor="middle" fontSize="18" fontWeight="600" letterSpacing="0.36" className="fill-foreground font-sans">
        {t("look.factory.machine")}
      </text>
    </svg>
  );
}

/** What stands on a side, drawn small from the machine's point of view. */
const ZONE_PICTURES: Record<Zone, ReactNode> = {
  // Two uprights, three beams, and loads on the shelves.
  racks: (
    <>
      <path d="M4 2v27M44 2v27M4 10.5h40M4 19.5h40M4 28.5h40" fill="none" />
      <rect x="8" y="4" width="10" height="6.5" rx="0.5" />
      <rect x="20" y="5.5" width="9" height="5" rx="0.5" />
      <rect x="8" y="13" width="9" height="6.5" rx="0.5" />
      <rect x="30" y="13" width="10" height="6.5" rx="0.5" />
      <rect x="19" y="22" width="10" height="6.5" rx="0.5" />
      <rect x="31" y="23.5" width="9" height="5" rx="0.5" />
    </>
  ),
  // A bench with a vice and a toolbox on top, and a shelf underneath.
  benches: (
    <>
      <rect x="3" y="13" width="42" height="3.5" rx="0.5" />
      <path d="M7 16.5V29M41 16.5V29M7 24h34" fill="none" />
      <path d="M9 13V8h7v5M12.5 8V5.5M10 5.5h5" fill="none" />
      <rect x="25" y="7" width="13" height="6" rx="1" />
      <path d="M29 7V5h5v2" fill="none" />
    </>
  ),
  // A roller door in its frame, with the floor in front.
  dock: (
    <>
      <path d="M5 29V3h38v26" fill="none" />
      <rect x="9" y="6" width="30" height="23" rx="0.5" />
      <path d="M9 10.5h30M9 15h30M9 19.5h30M9 24h30" fill="none" />
      <path d="M1 29h46" fill="none" />
    </>
  ),
  // A wide opening through the wall, with striped posts and a crossing marked on the floor.
  gate: (
    <>
      <path d="M2 3h44" fill="none" />
      <rect x="2" y="6" width="9" height="23" rx="0.5" />
      <rect x="37" y="6" width="9" height="23" rx="0.5" />
      <path d="M13 29V6h22v23M13 11l3-3M13 17l3-3M13 23l3-3M32 11l3-3M32 17l3-3M32 23l3-3" fill="none" />
      <path d="M1 29h46M19 29l-2 -4M24 29v-4M29 29l2 -4" fill="none" />
    </>
  ),
  // Only the marks on the floor: nothing stands here.
  open: <path d="M8 13V8h6M34 8h6v5M40 19v5h-6M14 24H8v-5" fill="none" />,
};

export function ZonePicture({ zone, className }: { zone: Zone; className?: string }) {
  return (
    <svg viewBox="0 0 48 31" aria-hidden className={className}>
      <g {...INK} strokeWidth="1.5" strokeLinecap="round">
        {ZONE_PICTURES[zone]}
      </g>
    </svg>
  );
}
