"use client";

import { angleText, drawn, type Frame, type Mechanism, type Stand } from "@kinemate/make/concept";
import { numberText, t } from "@kinemate/words";
import { type ComponentProps, memo, type ReactNode } from "react";
import { createNow, type Now, useNow } from "../use-now";

const words = () => ({ degrees: angleText, mm: (value: number) => t("make.concept.mm", { n: numberText(value, 1) }) });

/** The views of a mechanism as it stands at one moment, with the plain signs an engineer draws. `plain`: only its lines, for a small picture. */
export function SketchLines({ mechanism, frames, stand, width, height, plain, blocked, children }: { mechanism: Mechanism; frames: readonly Frame[]; stand: Stand; width: number; height: number; plain?: boolean; /** The bodies that stand in each other's way. */ blocked?: readonly string[]; children?: ReactNode }) {
  return (
    <svg width={width} height={height} role="img" aria-label={t("make.concept.sketch")} className="concept-sheet block">
      {frames.map((frame) => (
        <View key={frame.view} {...{ mechanism, frame, stand, plain, blocked }} titled={!plain && frames.length > 1} />
      ))}
      {children}
    </svg>
  );
}

const STILL = createNow<Stand | null>(null);

/** The same, drawn again for each picture while it moves, and nothing around it. Without `live`, or a place in it for this mechanism, it stands at `stand`. */
export function MovingLines({ live, stand, ...rest }: ComponentProps<typeof SketchLines> & { live: Now<Stand | null> | null }) {
  const now = useNow(live ?? STILL);
  return <SketchLines stand={now && rest.mechanism.joints.every(({ id }) => id in now.values) ? now : stand} {...rest} />;
}

const View = memo(function View({ mechanism, frame, stand, plain, blocked, titled }: { mechanism: Mechanism; frame: Frame; stand: Stand; plain?: boolean; blocked?: readonly string[]; titled: boolean }) {
  const { strokes, words: said } = drawn(mechanism, frame, stand, words());
  const names = new Map(mechanism.bodies.map(({ id, name }) => [id, name]));
  return (
    <g data-view={frame.view}>
      {strokes.map(({ kind, body, d }, at) => (
        <path key={at} d={d} data-kind={kind} data-blocked={(body && blocked?.includes(body)) || undefined} data-says={plain || !body ? undefined : names.get(body)} />
      ))}
      {said.filter(({ kind }) => !plain || kind === "sign").map(({ at, text, kind, side }, k) => (
        <text key={k} x={at[0]} y={at[1]} data-kind={kind} style={{ textAnchor: side }}>
          {text}
        </text>
      ))}
      {titled && (
        <text x={frame.title[0]} y={frame.title[1]} data-kind="title">
          {t(`make.sheet.views.${frame.view}`)}
        </text>
      )}
    </g>
  );
});
