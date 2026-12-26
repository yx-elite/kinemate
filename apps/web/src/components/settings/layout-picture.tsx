import type { PanelLayout } from "@/components/model/panels";
import { ToyMachine } from "./toy-machine";

/**
 * The picture's size in pixels where it has room, and the edges of the page drawn in it: beside the sidebar, and 3 all round.
 * Every panel, line and bar stands on whole pixels, so it is sharp on a plain monitor too.
 */
const WIDE = 168;
const HIGH = 104;
const LEFT = 9;
const TOP = 3;
const RIGHT = WIDE - 3;
const FOOT = HIGH - 3;

/** How high the timeline is, and how wide the panel on either side, where they are docked. */
const TIMELINE = 23;
const PARTS = 32;
const DETAILS = 34;

type Spot = { x: number; y: number; w: number; h: number };

/** A small picture of a module's page with its panels in one of the ready-made places: the parts, the machine, the details and the timeline. In the colours of the theme you use (`tiny-page`). */
export function LayoutPicture({ layout }: { layout: PanelLayout }) {
  const float = layout === "float";
  const left = layout === "sides" ? PARTS : 0;
  const right = float ? 0 : DETAILS;
  const foot = float ? 0 : TIMELINE;
  const high = FOOT - TOP - foot;
  const middle = { x: (LEFT + left + RIGHT - right) / 2, y: (TOP + FOOT - (float ? 22 : foot)) / 2 };
  return (
    <svg aria-hidden viewBox={`0 0 ${WIDE} ${HIGH}`} className="tiny-page block w-full">
      <Bar x={0} y={0} w={WIDE} h={HIGH} fill="ground" corner={0} />
      {[6, 14, 21, 28].map((y, index) => (
        <Bar key={y} x={3} y={y} w={3} h={3} fill={index ? "word" : "title"} />
      ))}
      <Bar x={2} y={HIGH - 9} w={5} h={5} fill="word" corner={2.5} />
      {/* The page is a drawing of its own, so nothing on it passes its edge. */}
      <svg x={LEFT} y={TOP} width={RIGHT - LEFT} height={FOOT - TOP} viewBox={`${LEFT} ${TOP} ${RIGHT - LEFT} ${FOOT - TOP}`}>
        <Bar x={LEFT} y={TOP} w={RIGHT - LEFT} h={FOOT - TOP} fill="stage" corner={0} />
        <ToyMachine {...middle} scale={4.7} />
        {layout !== "right" && <Parts {...(float ? { x: LEFT + 4, y: TOP + 4, w: 30, h: 44 } : { x: LEFT, y: TOP, w: PARTS, h: high })} float={float} />}
        <Details {...(float ? { x: RIGHT - 37, y: TOP + 4, w: 32, h: 32 } : { x: RIGHT - DETAILS, y: TOP, w: DETAILS, h: high })} float={float} />
        <Timeline {...(float ? { x: LEFT + 4, y: FOOT - 22, w: RIGHT - LEFT - 9, h: 17 } : { x: LEFT, y: FOOT - TIMELINE, w: RIGHT - LEFT, h: TIMELINE })} float={float} />
      </svg>
    </svg>
  );
}

function Bar({ x, y, w, h = 2, fill, corner = 1 }: { x: number; y: number; w: number; h?: number; fill: string; corner?: number }) {
  return <rect x={x} y={y} width={w} height={h} rx={corner} fill={`var(--tiny-${fill})`} />;
}

/** A panel and its line, which fills one row of pixels and not two halves. A docked one is a pixel bigger all round, so it has a line only towards the stage. */
function Panel({ x, y, w, h, float, title }: Spot & { float: boolean; title?: number }) {
  const out = float ? -0.5 : 0.5;
  return (
    <>
      <rect x={x - out} y={y - out} width={w + (float ? 0 : 1)} height={h + (float ? 0 : 1)} rx={float ? 3 : 0} fill="var(--tiny-panel)" stroke="var(--tiny-line)" />
      {title && <Bar x={x + 5} y={y + 5} w={title} fill="title" />}
    </>
  );
}

/** The rows of the parts tree: how far each is set in, and how long its name is. */
const TREE = [[0, 17], [3, 13], [3, 15], [6, 9], [3, 14], [0, 15], [3, 11], [3, 14]] as const;

function Parts({ float, ...spot }: Spot & { float: boolean }) {
  const { x, y, w } = spot;
  return (
    <>
      <Panel {...spot} float={float} title={11} />
      {TREE.slice(0, float ? 5 : 8).map(([inset, long], index) => (
        <g key={index}>
          <Bar x={x + 5 + inset} y={y + 12 + index * 6} w={2} fill="word" corner={0.5} />
          <Bar x={x + 9 + inset} y={y + 12 + index * 6} w={Math.min(long, w - 13 - inset)} fill="faint" />
        </g>
      ))}
    </>
  );
}

function Details({ float, ...spot }: Spot & { float: boolean }) {
  const { x, y, w } = spot;
  return (
    <>
      <Panel {...spot} float={float} title={13} />
      {[8, 10, 6].map((long, index) => (
        <g key={long}>
          <Bar x={x + 5} y={y + 12 + index * 6} w={8} fill="faint" />
          <Bar x={x + w - 4 - long} y={y + 12 + index * 6} w={long} fill="word" />
        </g>
      ))}
      {!float && [31, 42].map((down) => <Bar key={down} x={x + 5} y={y + down} w={w - 9} h={7} fill="field" corner={2} />)}
    </>
  );
}

/** The steps of the cycle: where each starts and how long it takes, as shares of the timeline, and how long its name is. */
const STEPS = [[0, 0.28, 14], [0.26, 0.28, 11], [0.52, 0.22, 16]] as const;

function Timeline({ float, ...spot }: Spot & { float: boolean }) {
  const { x, y, w } = spot;
  const line = w - 34;
  return (
    <>
      <Panel {...spot} float={float} />
      {STEPS.slice(0, float ? 2 : 3).map(([from, long, name], index) => (
        <g key={from}>
          <Bar x={x + 5} y={y + (float ? 5 : 4) + index * 6} w={name} fill="faint" />
          <Bar x={x + 29 + Math.round(from * line)} y={y + (float ? 4 : 3) + index * 6} w={Math.round(long * line)} h={4} fill="word" />
        </g>
      ))}
    </>
  );
}
