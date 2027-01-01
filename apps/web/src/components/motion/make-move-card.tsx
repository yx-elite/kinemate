"use client";

import { type DrawnBox, type MotionChange, type MotionFile, sameContents, type Up } from "@kinemate/schema";
import type { DrawnFace, PreviewHandle } from "@kinemate/viewer";
import { numberText, t } from "@kinemate/words";
import { FlipVertical2, MousePointerClick, RotateCcw, X } from "lucide-react";
import { type RefObject, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Group, Info } from "@/components/look/parts";
import { DetailsCard, ReadOnlyWhy } from "@/components/model/details-card";
import { PanelHead } from "@/components/model/panel";
import { CARD_FOOT, CARD_TITLE } from "@/components/model/stage-card";
import { Tool, useDoneKeys } from "@/components/model/stage-tools";
import { NumberField } from "@/components/number-field";
import { Segmented } from "@/components/segmented";
import { still } from "@/components/still-icon";
import { Tag } from "@/components/tag";
import { Tip } from "@/components/tip";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Slider } from "@/components/ui/slider";
import { drawn } from "@/lib/drawn";
import { adding, asKind, axisName, cantJoin, draftFrom, draftOf, editing, idFor, kindStays, madeOf, type MoveDraft, type MoveKind, moverIn, namesIn, onto, previewEdit, previewOf, snapped, toggled } from "./make-move";
import { KIND_ICONS } from "./proposal-view";

/** A move you make, or the one with the short name `id` as you edit it, which was `from` as you last saw it, with the box around its parts as drawn: null while none of them draws. */
type Making = { id?: string; from?: MoveDraft; draft: MoveDraft; box: DrawnBox | null };

/** What the card says about the move you edit: how far it went (`travel`, for the same kind of move), whether its kind has to stay, how many steps move it, and how many of those, and of the approved ones, go to its new end. */
export type Edited = { travel?: number; kindStays: boolean; steps: number; follow: number; approved: number };

const NO_CHANGES: readonly MotionChange[] = [];

/**
 * What is left of `making` as `motion` is now: nothing once Undo, Kinora or a teammate took away the move
 * you edit. When they changed it, the card shows their change, and only what you changed in the card stays yours. One that a
 * new step leans on since then has its own kind again: only its name and parts stay as you have them.
 */
function standing(making: Making | undefined, motion: MotionFile | null): Making | undefined {
  if (making?.id === undefined) return making;
  const mover = motion && moverIn(motion, making.id);
  if (!mover) return undefined;
  const saved = draftFrom(mover);
  const draft = making.from && !sameContents(making.from, saved) ? onto(making.draft, making.from, saved) : making.draft;
  const { kind, name, parts } = draft;
  if (kind !== saved.kind && kindStays(motion, mover.id)) return { ...making, from: saved, draft: { ...saved, name, parts } };
  return draft === making.draft ? making : { ...making, from: saved, draft };
}

/**
 * Making a move by hand: `start` opens it for the parts at `paths`, or with no part yet, a click on a part (`toggle`) adds
 * it or takes it away, and a picked face (`picked`) sets the way it goes, and for a turn the point it
 * turns about. Meanwhile the stage shows `preview`: the motion with the new move in it, and an arrow
 * for its way. `make` adds it to `motion`, the saved motion, through `change`, so Undo takes it back.
 *
 * `edit` opens the same card for the belt, slide or turn `id` that is there, yours or Kinora's:
 * `make` then saves what you changed. It closes by itself once the motion has no such mover any more.
 */
export function useMakeMove({ view, motion, change, up, nameOf }: { view: RefObject<PreviewHandle | null>; motion: MotionFile | null; change: (changes: readonly MotionChange[]) => boolean; up: Up; nameOf: (path: string) => string }) {
  const [shown, setShown] = useState<Making>();
  // The move as it is now, also within one key press: Enter in a field keeps its number, then makes
  // the move, before the page shows the number.
  const latest = useRef<Making>(undefined);
  const setMaking = (next: Making | undefined) => {
    latest.current = next;
    setShown(next);
  };
  const making = standing(shown, motion);
  if (making !== shown) setShown(making);
  useEffect(() => {
    latest.current = making;
  }, [making]);
  /** `draft` as it is now, measured again when its parts changed. */
  const withParts = (draft: MoveDraft): Making => {
    const before = latest.current;
    return { ...before, draft, box: before?.draft.parts === draft.parts ? before.box : (view.current?.measure(draft.parts) ?? null) };
  };
  const draft = making?.draft;
  const box = making?.box ?? null;
  const was = making?.id !== undefined && motion ? moverIn(motion, making.id) : undefined;
  const changes = motion && was && draft && box ? editing(motion, was.id, draft, box, up) : NO_CHANGES;
  const preview = !draft || !box ? null : motion && was ? previewEdit(motion, was.id, draft, box, up) : previewOf(motion, draft, idFor(draft.name, namesIn(motion)), box, up);
  const steps = changes.flatMap((change) => (change.change === "step" ? [change.step.id] : []));
  const edited: Edited | undefined =
    motion && was && draft
      ? {
          ...("travel" in was && was.kind === draft.kind && was.travel !== draft.travel && { travel: was.travel }),
          kindStays: kindStays(motion, was.id),
          steps: motion.steps.filter((step) => step.do === "move" && step.group === was.id).length,
          follow: steps.length,
          approved: motion.steps.filter((step) => step.approved && steps.includes(step.id)).length,
        }
      : undefined;
  return {
    draft,
    box,
    preview,
    edited,
    start(paths: readonly string[]) {
      latest.current = undefined;
      // Of several, those that move already stay out, and the first one says why.
      const whys = paths.map((path) => (paths.length > 1 ? cantJoin(path, [], motion, nameOf) : null));
      const why = whys.find((one) => one !== null);
      if (why) toast.error(why);
      const parts = paths.filter((_, at) => whys[at] === null);
      setMaking(withParts(draftOf(parts, parts.length === 0 ? t("chat.move.title") : nameOf(parts[0]), up)));
    },
    edit(id: string) {
      const mover = motion && moverIn(motion, id);
      if (!mover) return;
      latest.current = undefined;
      const from = draftFrom(mover);
      setMaking({ ...withParts(from), id, from });
    },
    change: (next: MoveDraft) => setMaking(withParts(next)),
    /** Makes it another kind of move. */
    kind(kind: MoveKind) {
      const now = latest.current;
      if (now) setMaking({ ...now, draft: asKind(now.draft, kind, now.box, up) });
    },
    /** Adds the part at `path` to the move, or takes it away. A part that can't join says why. */
    toggle(path: string) {
      const now = latest.current?.draft;
      if (!now) return;
      const why = now.parts.includes(path) ? null : cantJoin(path, now.parts, motion, nameOf, latest.current?.id);
      if (why) toast.error(why);
      else setMaking(withParts({ ...now, parts: toggled(now.parts, path) }));
    },
    /** A face picked for the way it goes: square to the face, and for a turn through the face's middle. */
    picked(face: DrawnFace) {
      const now = latest.current?.draft;
      if (now) setMaking(withParts({ ...now, axis: snapped(face.normal), ...(now.kind === "turn" && { pivot: face.middle }) }));
    },
    make() {
      const now = latest.current;
      if (!now?.box || now.draft.parts.length === 0) return;
      if (now.id !== undefined) {
        const changes = motion ? editing(motion, now.id, now.draft, now.box, up) : NO_CHANGES;
        if (changes.length === 0 || change(changes)) setMaking(undefined);
        return;
      }
      const made = madeOf(now.draft, idFor(now.draft.name, namesIn(motion)), now.box, up);
      if (change([adding(motion, made)])) setMaking(undefined);
    },
    cancel: () => setMaking(undefined),
  };
}

/** The axes a move can go along, and, only while it is one, a slanted way from a picked face. */
const AXES = [
  { value: "X", label: "X" },
  { value: "Y", label: "Y" },
  { value: "Z", label: "Z" },
] as const;
const slanted = () => [...AXES, { value: "face", label: t("chat.move.face") }] as const;
const KINDS = [
  { value: "slide", icon: still(KIND_ICONS.slide) },
  { value: "turn", icon: still(KIND_ICONS.turn) },
  { value: "belt", icon: still(KIND_ICONS.belt) },
] as const;

/** The sign of the way along its axis. */
const SIGNS = [
  { value: "−", label: "−" },
  { value: "+", label: "+" },
] as const;

type Props = {
  draft: MoveDraft;
  /** Set while you edit a move that is there. */
  edited?: Edited;
  /** Whether its parts draw, so it can be made. */
  measured: boolean;
  nameOf: (path: string) => string;
  onChange: (draft: MoveDraft) => void;
  /** Makes it another kind of move. */
  onKind: (kind: MoveKind) => void;
  /** Starts picking a face for the way it goes. */
  onPick: () => void;
  onRemove: (path: string) => void;
  onMake: () => void;
  onCancel: () => void;
  /** Why the move can't be made now, such as when someone else builds. The card keeps it meanwhile. */
  readOnlyWhy?: string;
};

/**
 * The card in the details panel while you make a move: its name, a slide, a turn or a belt, the way
 * it goes, along an axis or square to a face you pick, then how far a slide or turn goes and where
 * the drawing shows it, or a belt's speed, and its parts. A turn goes about the middle of its parts,
 * or about the middle of the face you picked, such as the end of its pin. Enter makes it and Escape
 * cancels it, unless a menu is open or a field has the keys.
 *
 * With `edited` it is the card of a move that is there: it says how far that went before, and how many
 * steps go to its new end. Its kind stays once steps or other moves lean on it.
 */
export function MakeMoveCard({ draft, edited, measured, nameOf, onChange, onKind, onPick, onRemove, onMake, onCancel, readOnlyWhy }: Props) {
  const named = axisName(draft.axis);
  const unit = t(draft.kind === "turn" ? "common.unit.degrees" : "common.unit.mm");
  const set = (next: Partial<MoveDraft>) => onChange({ ...draft, ...next });
  const flip = () => set({ axis: draft.axis.map((part) => 0 - part) as MoveDraft["axis"] });
  const turn = draft.kind === "turn";
  /** How far along its stroke, with its unit. */
  const far = (value: number) => {
    const shown = numberText(value, 3, { useGrouping: false });
    return turn ? t("chat.move.degrees", { angle: shown }) : t("common.mm", { value: shown });
  };
  const pivotAt = (point: readonly number[]) => {
    const [x, y, z] = point.map((part) => numberText(Math.round(part), 0, { useGrouping: false }));
    return t("chat.move.pivot.point", { x: x!, y: y!, z: z! });
  };
  const Icon = KIND_ICONS[draft.kind];
  const title = t(edited ? "chat.move.edit.title" : "chat.move.title");
  const kinds = <Segmented size="sm" label={t("chat.move.kind")} value={draft.kind} onChange={onKind} disabled={edited?.kindStays} className="flex w-full *:flex-1 *:px-1" choices={KINDS.map((kind) => ({ ...kind, label: t(`chat.move.kinds.${kind.value}`) }))} />;
  const ready = measured && draft.parts.length > 0 && !readOnlyWhy;
  const keys = useDoneKeys<HTMLElement>(() => ready && onMake(), onCancel);
  return (
    <DetailsCard {...keys} aria-label={title}>
      <PanelHead close={t(edited ? "chat.move.edit.close" : "chat.move.close")} onClose={onCancel}>
        <Icon aria-hidden size={14} className="shrink-0" />
        <h2 className={CARD_TITLE}>{title}</h2>
        <span className="-ml-1 flex-1">
          <Info label={t(edited ? "chat.move.edit.info" : "chat.move.info")}>{t(edited ? "chat.move.edit.about" : "chat.move.about")}</Info>
        </span>
      </PanelHead>
      <ScrollArea fade className="min-h-0 flex-auto">
        <div className="card-fields flex flex-col gap-3.5 px-3 pt-0.5 pb-3.5">
          <ReadOnlyWhy>{readOnlyWhy}</ReadOnlyWhy>
          <Input aria-label={t("chat.move.name")} value={draft.name} maxLength={80} onChange={(event) => set({ name: event.target.value })} className="h-7 w-full px-2" />
          {edited?.kindStays ? (
            <Tip label={t("chat.move.edit.kindStays")}>
              <div>{kinds}</div>
            </Tip>
          ) : (
            kinds
          )}
          <Group label={t(turn ? "chat.move.turnsAbout.name" : "chat.move.way.name")} info={t(turn ? "chat.move.turnsAbout.about" : "chat.move.way.about")}>
            {() => (
              <div className="flex flex-col gap-1">
                <div className="flex items-center gap-1.5">
                  {/* Plus or minus along the axis. A slanted way has no sign, so it flips instead. */}
                  {named ? (
                    <Segmented size="sm" label={t("chat.move.sign")} value={named.slice(0, 1) as "+" | "−"} onChange={(sign) => sign !== named.slice(0, 1) && flip()} className="flex shrink-0 *:w-7 *:px-0" choices={SIGNS} />
                  ) : (
                    <Button variant="raised" size="sm" onClick={flip}>
                      <FlipVertical2 />
                      {t("chat.move.flip")}
                    </Button>
                  )}
                  <Segmented
                    size="sm"
                    label={t(turn ? "chat.move.turnsAbout.axis" : "chat.move.way.axis")}
                    value={(named?.slice(1) as "X" | "Y" | "Z" | undefined) ?? "face"}
                    onChange={(axis) => axis !== "face" && set({ axis: [axis === "X" ? 1 : 0, axis === "Y" ? 1 : 0, axis === "Z" ? 1 : 0] })}
                    className="flex min-w-0 flex-1 *:flex-1 *:px-1"
                    choices={named ? AXES : slanted()}
                  />
                  <Button variant="raised" size="sm" onClick={onPick}>
                    <MousePointerClick />
                    {t("chat.move.pickFace")}
                  </Button>
                </div>
                {turn && (
                  <p className="flex h-7 items-center gap-1 text-(length:--fs-note) text-muted-foreground">
                    {drawn("chat.move.pivot.at", { point: <span className="truncate font-medium text-foreground tabular-nums">{draft.pivot ? pivotAt(draft.pivot) : t("chat.move.pivot.middle")}</span> })}
                    <Info label={t("chat.move.pivot.info")}>{t("chat.move.pivot.about")}</Info>
                    {draft.pivot && (
                      <Tool label={t("chat.move.pivot.reset")} render={<Button variant="quiet" size="icon-sm" onClick={() => set({ pivot: null })} className="-mr-1.5 ml-auto" />}>
                        <RotateCcw size={14} />
                      </Tool>
                    )}
                  </p>
                )}
              </div>
            )}
          </Group>
          {draft.kind === "belt" ? (
            <Group label={t("chat.move.speed.name")} info={t("chat.move.speed.about")}>
              {() => <NumberField label={t("chat.move.speed.name")} value={draft.speed} unit={t("common.unit.speed")} onCommit={(speed) => set({ speed })} className="w-full" />}
            </Group>
          ) : (
            <div className="flex flex-col gap-2">
              <div className="grid grid-cols-2 gap-2">
                <Group label={t(turn ? "chat.move.angle.name" : "chat.move.stroke.name")} info={t(turn ? "chat.move.angle.about" : "chat.move.stroke.about")}>
                  {() => <NumberField label={t(turn ? "chat.move.angle.name" : "chat.move.stroke.name")} value={draft.travel} unit={unit} least={1} onCommit={(travel) => set({ travel, drawnAt: Math.min(draft.drawnAt, travel) })} className="w-full" />}
                </Group>
                <Group label={t("chat.move.drawnAt.name")} info={t("chat.move.drawnAt.about")}>
                  {() => <NumberField label={t("chat.move.drawnAt.name")} value={draft.drawnAt} unit={unit} most={draft.travel} onCommit={(drawnAt) => set({ drawnAt })} className="w-full" />}
                </Group>
              </div>
              {/* Where it stands on its stroke, as you drag: a tenth of its unit at a time. */}
              <Slider label={t("chat.move.drawnAt.name")} value={draft.drawnAt} min={0} max={draft.travel} step={0.1} onChange={(drawnAt) => set({ drawnAt })} valueText={far} />
              <p className="-mt-1 flex justify-between text-(length:--fs-note) text-muted-foreground tabular-nums">
                <span>0</span>
                {edited?.travel !== undefined && <span>{t("chat.move.edit.was", { travel: far(edited.travel) })}</span>}
                <span>{far(draft.travel)}</span>
              </p>
              {edited?.travel !== undefined && edited.steps > 0 && (
                <p className="text-(length:--fs-note) text-muted-foreground tabular-nums">
                  {edited.follow > 0 ? t(edited.approved > 0 ? "chat.move.edit.followApproved" : "chat.move.edit.follow", { count: edited.follow, end: far(draft.travel) }) : t("chat.move.edit.stay", { count: edited.steps })}
                </p>
              )}
            </div>
          )}
          <Group label={t("chat.move.parts")} action={<Tag>{draft.parts.length}</Tag>}>
            {() => (
              <div className="-mt-1 flex flex-col text-(length:--fs-note)">
                <ul aria-label={t("chat.move.partsName")} className="flex flex-col">
                  {draft.parts.map((path) => (
                    <li key={path} data-says={path} className="flex h-7 items-center gap-2">
                      <span className="min-w-0 flex-1 truncate">{nameOf(path)}</span>
                      <Button variant="quiet" size="icon-sm" aria-label={t("chat.move.takeOut", { part: nameOf(path) })} onClick={() => onRemove(path)} className="-mr-1.5">
                        <X size={14} />
                      </Button>
                    </li>
                  ))}
                </ul>
                <p className="flex h-7 items-center text-muted-foreground">{t("chat.move.addParts")}</p>
              </div>
            )}
          </Group>
        </div>
      </ScrollArea>
      <div className={`${CARD_FOOT} justify-end`}>
        <Tool label={t("common.cancel")} keys="esc" render={<Button variant="raised" size="sm" onClick={onCancel} />}>
          {t("common.cancel")}
        </Tool>
        <Tool label={t(edited ? "chat.move.edit.saveName" : "chat.move.makeName")} keys="enter" render={<Button data-guide={edited ? undefined : "make-motion"} size="sm" disabled={!ready} onClick={onMake} />}>
          {t(edited ? "common.save" : "chat.move.make")}
        </Tool>
      </div>
    </DetailsCard>
  );
}
