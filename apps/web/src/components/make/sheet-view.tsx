"use client";

import { angleText, layOut, type Resolved } from "@kinemate/make";
import { numberText, t } from "@kinemate/words";
import { useEffectEvent, useLayoutEffect, useMemo, useRef } from "react";
import { EASING_FLUID, lessMotion } from "@/lib/glide";
import type { Paper } from "./film-preview";
import { sheetFor } from "./sheet-fold";
import type { Place } from "./paper-layer";
import { paceOf, SheetCursor } from "./sheet-cursor";

type Flat = readonly [number, number];
const path = (points: readonly Flat[]) => `M${points.map(([x, y]) => `${x.toFixed(2)} ${y.toFixed(2)}`).join("L")}Z`;
/** How far an arrowhead reaches along its line and beside it, in pixels. */
const ARROW = [7, 2] as const;

/** How long a view glides when a new step makes the machine bigger, and how the lines of a new part come in, one part after the other, in ms. */
const [GLIDES, COMES, APART, AT_MOST] = [460, 420, 70, 560];

type Laid = ReturnType<typeof layOut>;
type Stood = { machine: Resolved; laid: Laid; left: number; top: number };
/** Where the top view stands on the stage. The floor grid under the drawing goes by it. */
const placeOf = ({ laid, left, top }: Stood): Place => {
  const [x, y] = laid.views.find(({ id }) => id === "top")!.zero;
  return { x: left + x, y: top + y, scale: laid.scale };
};

/**
 * A step of the plan just came, or the sheet has more or less room: what was there glides to its new place on the sheet, the grid under it with it, and then the
 * lines that are new come in. Where the cursor goes round (`led`), each comes as it gets there. The browser only moves and fades what is drawn already.
 */
function useGrowth(machine: Resolved, laid: Laid, left: number, top: number, led: boolean, pulls: boolean, onPlace: (place: Place) => void) {
  const sheet = useRef<SVGSVGElement>(null);
  const was = useRef<(Stood & { parts: ReadonlySet<string> }) | null>(null);
  const tell = useEffectEvent(onPlace);
  useLayoutEffect(() => {
    const before = was.current;
    const stands: Stood = { machine, laid, left, top };
    was.current = { ...stands, parts: new Set(machine.parts.map(({ id }) => id)) };
    const to = placeOf(stands);
    // A window you pull takes the sheet along at once, and so does a size.
    if (!before || lessMotion() || pulls || "resizing" in document.documentElement.dataset) tell(to);
    if (!sheet.current || lessMotion() || pulls) return;
    const [dx, dy] = before ? [before.left - left, before.top - top] : [0, 0];
    const moved = before && !("resizing" in document.documentElement.dataset) && (before.laid !== laid || dx !== 0 || dy !== 0) ? before : null;
    const found = (part: string) => [...sheet.current!.querySelectorAll<SVGElement>(`[data-part="${part}"]`)];
    let leads: Animation | undefined;
    for (const { id, zero } of moved ? laid.views : []) {
      const old = moved!.laid.views.find((view) => view.id === id)!.zero;
      const by = moved!.laid.scale / laid.scale;
      const goes = sheet.current.querySelector(`[data-view="${id}"]`)?.animate([{ transform: `translate(${old[0] + dx - zero[0] * by}px, ${old[1] + dy - zero[1] * by}px) scale(${by})` }, { transform: "none" }], { duration: GLIDES, easing: EASING_FLUID });
      if (id === "top") leads = goes;
    }
    let frame = 0;
    if (moved && leads) {
      // By the clock of the lines themselves, so the grid never lags behind them.
      const from = placeOf(moved);
      const follow = () => {
        const share = leads.playState === "finished" ? 1 : (leads.effect?.getComputedTiming().progress ?? 0);
        tell({ x: from.x + (to.x - from.x) * share, y: from.y + (to.y - from.y) * share, scale: from.scale + (to.scale - from.scale) * share });
        if (share < 1) frame = requestAnimationFrame(follow);
      };
      follow();
    } else tell(to);
    const stop = () => cancelAnimationFrame(frame);
    if (before?.machine === machine) {
      for (const element of moved ? sheet.current.querySelectorAll("[data-words], .plan-title") : []) element.animate([{ opacity: 0 }, {}], { duration: COMES, delay: GLIDES / 2, easing: EASING_FLUID, fill: "backwards" });
      return stop;
    }
    const wait = before ? GLIDES / 2 : 0;
    const comes = (element: Element, delay: number) => element.animate([{ opacity: 0 }, {}], { duration: COMES, delay: wait + delay, easing: EASING_FLUID, fill: "backwards" });
    const fresh = machine.parts.filter(({ id }) => !before?.parts.has(id));
    fresh.forEach(({ id }, k) => found(id).forEach((element) => (led ? comes(element, paceOf(fresh.length) * (k + 0.5) - wait) : comes(element, Math.min(AT_MOST, k * APART)))));
    // A number or a size that was there goes to its new place, and a new one comes in.
    const places = (laid: ReturnType<typeof layOut> | undefined) => new Map<string, Flat>([...(laid?.balloons ?? []).map(({ part, at }) => [`n ${part}`, at] as const), ...(laid?.dims ?? []).map(({ a, text }, k) => [`d ${k} ${text}`, a] as const)]);
    const [old, now] = [places(before?.laid), places(laid)];
    for (const element of sheet.current.querySelectorAll<SVGElement>("[data-words]")) {
      const [from, to] = [old.get(element.dataset.words!), now.get(element.dataset.words!)];
      if (from && to) element.animate([{ transform: `translate(${from[0] + dx - to[0]}px, ${from[1] + dy - to[1]}px)` }, { transform: "none" }], { duration: GLIDES, easing: EASING_FLUID });
      else comes(element, COMES / 2);
    }
    return stop;
  }, [machine, laid, left, top, led, pulls]);
  return sheet;
}

/** The plan as a drawing: front, side and top view with the main sizes, the far ends dashed, and the parts by their numbers. Drawn from the plan alone. */
export function SheetView({ machine, left, top, width, height, chosen, onChoose, drawing, pulls, on = null, onPlace }: Paper & { machine: Resolved; chosen: string | null; onChoose: (part: string | null) => void; /** Kinora draws on it: her cursor shows where. */ drawing: boolean; /** Somebody pulls a size: each step of it shows at once. */ pulls: boolean; on?: string | null; /** Hears where the top view stands on the stage, for each picture while it moves. */ onPlace: (place: Place) => void }) {
  const sheet = sheetFor(machine);
  const laid = useMemo(() => layOut(sheet, { width, height }), [sheet, width, height]);
  const svg = useGrowth(machine, laid, left, top, drawing, pulls, onPlace);
  const names = new Map(machine.parts.map((part) => [part.id, part.name]));
  return (
    <>
      <svg ref={svg} width={width} height={height} role="img" aria-label={t("make.sheet.label")} style={{ left, top }} className="plan-sheet absolute" onClick={() => onChoose(null)}>
        {laid.views.map((view) => (
          <g key={view.id} data-view={view.id}>
            {view.drawn.map(({ part, kind, points }, at) => (
              <path
                key={at}
                d={path(points)}
                data-part={part}
                data-kind={kind}
                data-chosen={part === chosen || undefined}
                data-says={kind === "body" || kind === "product" ? names.get(part) : undefined}
                onClick={(event) => {
                  event.stopPropagation();
                  onChoose(part === chosen ? null : part);
                }}
              />
            ))}
            <text x={view.title[0]} y={view.title[1]} className="plan-title">
              {t(`make.sheet.views.${view.id}`)}
            </text>
          </g>
        ))}
        {laid.dims.map((dim, at) => (
          <Size key={at} id={`d ${at} ${dim.text}`} {...dim} text={numberText(Number(dim.text), 1, { useGrouping: false })} />
        ))}
        {laid.arcs.map(({ points, way, degrees, at }, k) => (
          <g key={k} data-words="arc" className="plan-size">
            <path d={path(points).slice(0, -1)} />
            <path data-head="" d={headAt(points.at(-1)!, [-way[0], -way[1]])} />
            <text x={at[0]} y={at[1]} style={{ textAnchor: "start" }}>
              {angleText(degrees)}
            </text>
          </g>
        ))}
        {laid.balloons.map(({ part, n, at, to }) => (
          <g
            key={part}
            data-words={`n ${part}`}
            data-chosen={part === chosen || undefined}
            data-says={names.get(part)}
            className="plan-number"
            onClick={(event) => {
              event.stopPropagation();
              onChoose(part === chosen ? null : part);
            }}
          >
            <path d={`M${at.join(" ")}L${to.join(" ")}`} />
            <circle cx={to[0]} cy={to[1]} r={1.75} data-end="" />
            <circle cx={at[0]} cy={at[1]} r={10} />
            <text x={at[0]} y={at[1]}>
              {n}
            </text>
          </g>
        ))}
      </svg>
      {drawing && <SheetCursor on={on} machine={machine} laid={laid} left={left} top={top} />}
    </>
  );
}

/** An arrowhead with its tip at `tip`, whose body lies along `way`. */
const headAt = ([px, py]: Flat, [x, y]: Flat) => `M${px} ${py}L${px + x * ARROW[0] - y * ARROW[1]} ${py + y * ARROW[0] + x * ARROW[1]}L${px + x * ARROW[0] + y * ARROW[1]} ${py + y * ARROW[0] - x * ARROW[1]}Z`;

/** One size, as on a drawing: two thin lines out of the view, the line between them with its arrowheads, and the number on it. */
function Size({ id, a, b, from, text }: { id: string; a: Flat; b: Flat; from: readonly [Flat, Flat]; text: string }) {
  const long = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  const [x, y] = [(b[0] - a[0]) / long, (b[1] - a[1]) / long];
  // Between two lines that stand close, the arrowheads come from outside.
  const way = long < 3.2 * ARROW[0] ? -1 : 1;
  const [u, v]: [Flat, Flat] = [[x * way, y * way], [-x * way, -y * way]];
  const out = way < 0 ? ARROW[0] + 4 : 0;
  const upright = Math.abs(y) > Math.abs(x);
  const over = upright ? [3, 0] : [0, 3];
  const [mx, my] = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  return (
    <g data-words={id} className="plan-size">
      {([a, b] as const).map((end, k) => (
        <path key={k} d={`M${from[k]!.join(" ")}L${end[0] + over[0]!} ${end[1] + over[1]!}`} />
      ))}
      <path d={`M${a[0] - x * out} ${a[1] - y * out}L${b[0] + x * out} ${b[1] + y * out}`} />
      <path data-head="" d={`${headAt(a, u)}${headAt(b, v)}`} />
      <text transform={upright ? `translate(${mx - 5} ${my}) rotate(-90)` : `translate(${mx} ${my - 5})`}>{text}</text>
    </g>
  );
}
