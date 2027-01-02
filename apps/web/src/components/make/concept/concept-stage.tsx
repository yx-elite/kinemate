"use client";

import { airOf, atRest, checkNeeds, type Frame, frameOf, type Handle, handlesOf, pulled } from "@kinemate/make/concept";
import type { ConceptIdea, MakeNeed } from "@kinemate/schema";
import { numberText, t } from "@kinemate/words";
import { cn } from "cn";
import { Minus, MousePointer2, Plus } from "lucide-react";
import { type PointerEvent, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Tag } from "@/components/tag";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { useBox } from "@/hooks/use-box";
import { AGENT } from "@/lib/agent";
import { EASING_FLUID, lessMotion } from "@/lib/glide";
import { CycleBar, FOOT, type Room } from "../talk-stage";
import { offBy } from "./needs-list";
import { MovingLines } from "./sketch-lines";
import type { ConceptShown } from "./use-concept";
import { useShowing } from "./use-stand";

/** At the foot one under the other: what the sketch says, the movement buttons and what plays. Between two of them, how high a bar and a line of words are, in pixels. */
const [GAP, BAR, LINE] = [12, 36, 18];
/** The least room one of two cards side by side needs, in pixels. */
const CARD = 210;
/** Between two cards, and the most air over and under them: the row at the top has some too. */
const [BETWEEN, MOST] = [20, 32];

/** How the machine works: one idea big, to play with, or two side by side to choose from. */
export function ConceptStage({ concept, needs, room, running, canChoose, onChoose }: { concept: ConceptShown; needs: readonly MakeNeed[]; room: Room; running: boolean; canChoose: boolean; onChoose: (id: string) => void }) {
  if (!room.box) return null;
  const width = Math.max(200, room.box.width - room.covered.left - room.covered.right);
  const { top } = room.covered;
  const height = room.box.height - top - room.foot;
  const place = { left: room.covered.left, top, width, height };
  if (concept.idea) return <Sheet key={concept.idea.id} concept={concept} room={room} place={place} running={running} />;
  const cards = concept.ideas.map((idea) => <IdeaCard key={idea.id} idea={idea} needs={needs} canChoose={canChoose} onOpen={() => concept.show(idea.id)} onChoose={() => onChoose(idea.id)} />);
  // Too narrow for two side by side: one under the other, to scroll.
  const { side } = airOf(place);
  if (width < CARD * cards.length + 2 * side + BETWEEN)
    return (
      <div style={place} className="arrive absolute">
        <ScrollArea fade className="h-full">
          <ul className="flex flex-col items-center gap-5 px-3 pb-6">{cards}</ul>
        </ScrollArea>
      </div>
    );
  return (
    <ul style={{ ...place, paddingInline: side, paddingBlock: Math.min(side, MOST), gap: BETWEEN }} className="arrive absolute flex items-center justify-center">
      {cards}
    </ul>
  );
}

function Sheet({ concept, room, place, running }: { concept: ConceptShown; room: Room; place: { left: number; top: number; width: number; height: number }; running: boolean }) {
  const { idea, mechanism, worked, wrong, stands, sizes } = concept;
  const { width } = place;
  /** Where what stands over the bar of what plays ends. */
  const over = room.foot + GAP + (stands.cycle.long > 0 ? BAR + GAP : 0);
  const height = place.height - (running ? FOOT : over - room.foot + BAR + GAP + LINE);
  /** While you pull a handle the paper stays as it is, so the handle stays under your pointer. */
  const [pull, setPull] = useState<{ handle: Handle; from: number; x: number; y: number; frames: Frame[] } | null>(null);
  const fitted = useMemo(() => (mechanism && worked ? frameOf(mechanism, worked.play, { width, height }) : null), [mechanism, worked, width, height]);
  const frames = pull?.frames ?? fitted;
  if (!idea || !mechanism || !worked || !frames) return null;
  const stand = running ? atRest(mechanism) : stands.stand;
  if (!stand) return null;
  const grips = running ? [] : mechanism.bodies.filter((body) => body.grip);
  const product = mechanism.bodies.find(({ kind }) => kind === "product");
  const pulls = running || stands.cycle.playing ? [] : handlesOf(idea, mechanism, frames, stand);
  const sizeOf = (name: string) => idea.sizes.find((one) => one.name === name)!;
  const valueAt = (event: PointerEvent) => pulled(pull!.handle, pull!.from, [event.clientX - pull!.x, event.clientY - pull!.y], sizeOf(pull!.handle.size));
  // What you asked for comes first, then what stops the cycle.
  const said = wrong ?? stands.stopped?.why ?? worked.play.blocked[0]?.why;

  return (
    <>
      <div style={{ left: place.left, top: place.top }} className="absolute">
        <MovingLines live={running ? null : stands.live} mechanism={mechanism} frames={frames} stand={stand} width={width} height={height} blocked={stands.stopped?.about}>
          {pulls.map((handle) => {
            const size = sizeOf(handle.size);
            return (
              <circle
                key={handle.size}
                data-handle={pull?.handle.size === handle.size ? "held" : ""}
                data-says={`${size.label}: ${numberText(sizes[size.name]!, 1)} ${size.unit}`}
                cx={handle.at[0]}
                cy={handle.at[1]}
                r={6}
                onPointerDown={(event) => {
                  event.currentTarget.setPointerCapture(event.pointerId);
                  setPull({ handle, from: sizes[size.name]!, x: event.clientX, y: event.clientY, frames });
                }}
                onPointerMove={(event) => pull && concept.size(size.name, valueAt(event), false)}
                onPointerUp={(event) => {
                  if (!pull) return;
                  // In steps an engineer would write.
                  concept.size(size.name, Math.round(valueAt(event)), true);
                  setPull(null);
                }}
                onPointerCancel={() => setPull(null)}
              />
            );
          })}
        </MovingLines>
        {running && <Cursor at={lastOf(frames, mechanism)} />}
      </div>
      {!running && (
        <>
          <div style={{ left: room.covered.left, right: room.covered.right, bottom: over, gap: GAP }} className="pointer-events-none absolute flex flex-col items-center px-3">
            <p role="status" key={said ?? ""} data-wrong={said ? "" : undefined} className={cn("arrive text-center text-(length:--fs-row) leading-4.5", said ? "text-destructive" : "text-muted-foreground")}>
              {said ?? t("make.concept.free")}
            </p>
            <div role="group" aria-label={t("make.concept.movements")} className="menu pointer-events-auto flex h-9 max-w-full items-center gap-1 p-1">
              {mechanism.joints.flatMap((joint) => {
                if (!joint.drive) return [];
                const out = stands.stand ? Math.abs(stands.stand.values[joint.id] ?? 0) < 1e-6 : true;
                return (
                  <Button key={joint.id} variant="quiet" size="sm" onClick={() => stands.move(joint.id)}>
                    {(out ? joint.go : joint.back) ?? joint.name}
                  </Button>
                );
              })}
              {product &&
                grips.map((body) => (
                  <Button key={body.id} variant="quiet" size="sm" data-says={body.name} onClick={() => stands.grip(product.id, body.id)}>
                    {t(stand.held[product.id]?.by === body.id ? "make.concept.release" : "make.concept.grip")}
                  </Button>
                ))}
            </div>
          </div>
          {stands.cycle.long > 0 && <CycleBar room={room} cycle={stands.cycle} />}
        </>
      )}
    </>
  );
}

/** Where the last body she drew ends, for her cursor. */
function lastOf(frames: readonly Frame[], mechanism: NonNullable<ConceptShown["mechanism"]>): readonly [number, number] {
  const body = mechanism.bodies.at(-1);
  const box = body?.boxes.at(-1);
  const round = body?.rounds.at(-1);
  const spot = round ? round.at : box ? ([box.to[0], (box.from[1] + box.to[1]) / 2, box.to[2]] as const) : (body?.lines.at(-1)?.at(-1) ?? ([0, 0, 0] as const));
  return frames[0]!.at([spot[0], spot[1], spot[2]]);
}

/** Kinora's cursor on the sketch: it goes to what she just drew. */
function Cursor({ at: [x, y] }: { at: readonly [number, number] }) {
  const cursor = useRef<HTMLDivElement>(null);
  const to = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
  useLayoutEffect(() => {
    const element = cursor.current!;
    const from = element.style.transform ? getComputedStyle(element).transform : null;
    element.style.transform = to;
    if (from && !lessMotion()) element.animate([{ transform: from }, { transform: to }], { duration: 300, easing: EASING_FLUID });
  }, [to]);
  return (
    <div aria-hidden ref={cursor} className="sheet-cursor pointer-events-none absolute top-0 left-0">
      <MousePointer2 size={18} strokeWidth={1.5} />
      <span>{AGENT}</span>
    </div>
  );
}

/** One of two ideas: its small moving picture, its strong points and its weak one, and what it takes. */
function IdeaCard({ idea, needs, canChoose, onOpen, onChoose }: { idea: ConceptIdea; needs: readonly MakeNeed[]; canChoose: boolean; onOpen: () => void; onChoose: () => void }) {
  const { mechanism, worked, stand, live } = useShowing(idea);
  const wrong = worked ? checkNeeds(needs, worked.measured).flatMap((one) => (one.ok === false ? [`${one.need.label} (${offBy(one)})`] : [])) : [];
  const picture = useRef<HTMLButtonElement>(null);
  const box = useBox(picture);
  const frames = useMemo(() => (mechanism && worked && box ? frameOf(mechanism, worked.play, { ...box, plain: true }) : null), [mechanism, worked, box]);
  return (
    <li className="idea-card flex max-h-full w-full max-w-110 min-w-0 flex-col">
      <div className="idea-sheet flex min-h-0 flex-col">
        <button ref={picture} type="button" aria-label={t("make.concept.open", { name: idea.name })} onClick={onOpen} className="idea-picture h-72 min-h-32 w-full shrink cursor-pointer">
          {mechanism && frames && stand && box && <MovingLines live={live} mechanism={mechanism} frames={frames} stand={stand} {...box} plain />}
        </button>
        <div className="flex flex-col gap-3 px-card pt-3 pb-card text-[13px]">
          <div className="flex flex-col gap-0.5">
            <h3 className="flex items-center gap-2 font-semibold">
              <span className="truncate">{idea.name}</span>
              {idea.best && <Tag>{t("chat.ask.recommended")}</Tag>}
            </h3>
            <p className="text-muted-foreground">{idea.how}</p>
          </div>
          <Points idea={idea} />
          <div className="text-muted-foreground tabular-nums">
            <p>{factsOf(idea, worked)}</p>
            {wrong.length > 0 && <p className="text-destructive">{t("make.concept.notKept", { needs: wrong.join(", ") })}</p>}
            {worked?.drives.some(({ cylinder }) => cylinder?.bore === null) && <p className="text-destructive">{t("make.concept.tooWeak")}</p>}
          </div>
          <div className="flex gap-2">
            <Button variant={idea.best ? "default" : "raised"} size="sm" disabled={!canChoose} onClick={onChoose}>
              {t("make.concept.use")}
            </Button>
            <Button variant="raised" size="sm" onClick={onOpen}>
              {t("make.concept.try")}
            </Button>
          </div>
        </div>
      </div>
    </li>
  );
}

export const Points = ({ idea }: { idea: ConceptIdea }) => (
  <ul className="flex flex-col gap-1 leading-4.5">
    {[...idea.good.map((text) => ({ text, good: true })), { text: idea.weak, good: false }].map(({ text, good }) => (
      <li key={text} className="flex gap-2">
        {good ? <Plus aria-label={t("make.concept.good")} size={13} className="mt-0.5 shrink-0 text-muted-foreground" /> : <Minus aria-label={t("make.concept.weak")} size={13} className="mt-0.5 shrink-0 text-muted-foreground" />}
        {text}
      </li>
    ))}
  </ul>
);

/** What an idea takes, as worked out on its sketch. Only the number of parts is Kinora's guess. */
export const factsOf = (idea: ConceptIdea, worked: ConceptShown["worked"]) =>
  [worked && t("make.concept.drives", { count: worked.drives.reduce((sum, { n }) => sum + n, 0) }), t("make.concept.parts", { count: idea.parts }), worked && worked.play.seconds > 0 && t("make.concept.cycle", { s: numberText(worked.play.seconds, 1) })].filter(Boolean).join(" · ");
