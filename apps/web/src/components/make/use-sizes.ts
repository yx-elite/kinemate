"use client";

import { resolvePlan, resolveSoFar } from "@kinemate/make";
import { type MakeState, sameContents } from "@kinemate/schema";
import { useEffect, useEffectEvent, useMemo, useState } from "react";
import { useUndoKeys } from "@/components/model/stage-tools";
import { type History, useHistory } from "@/components/model/use-history";
import { bareOf, type Broken, realValue, sized, swappedIn, type Values, withSizes } from "./sizes-live";
import type { Placed } from "./use-placed";
import { useWorked } from "./use-worked";

const NONE: Values = {};
/** What the history knows the sizes by: a step holds all of them. */
const SIZES = "sizes";
const NOTHING: readonly Broken[] = [];
const NOBODY: ReadonlySet<string> = new Set();

/** The sizes of a plan as the page shows them, and what you can do with them. */
export type SizesShown = {
  values: Record<string, number>;
  /** Sets a size. While you pull it, `done` is false: nothing is saved then. */
  set: (name: string, value: number, done: boolean) => void;
  /** Each size you set, to step back and forward through. */
  history: History;
  /** Back to the sizes Kinora designed, or null while they are the ones that stand. */
  reset: (() => void) | null;
  /** What the last one you set comes to: the next real value it took, the bought parts that change with it, and that the machine can't take it. */
  about: { name: string; took: number | null; swaps: { was: string; now: string }[]; refused: boolean } | null;
  broken: readonly Broken[];
};

/**
 * The sizes of the plan that `placed` stands by, live: while you pull one the machine is worked out again in the page for each picture, and no program runs. Once
 * you let go, `onSizes` saves it, and the changed parts are made again. Until that is over they show as they are planned. Another one meanwhile goes off at once, and the
 * helper drops what it still makes for the last.
 */
export function useSizes({ placed, whole, state, canEdit, onBegin, onSizes }: { placed: Placed | null; whole: boolean; state: Pick<MakeState, "running" | "parts" | "error" | "step" | "designed"> | undefined; canEdit: boolean; /** You took hold of one: the helper can get ready. */ onBegin: () => void; onSizes: (sizes: Record<string, number>) => Promise<unknown> }) {
  const plan = placed?.plan ?? null;
  const running = !!state?.running;
  /** What you set and the plan doesn't have yet. */
  const [tried, setTried] = useState<Values>(NONE);
  const [pulls, setPulls] = useState(false);
  /** The sizes that are on their way to the helper, whether that work began, and the parts that are made again, each with the mark of the shape it had. */
  const [sent, setSent] = useState<{ sizes: Values; began: boolean; old: Readonly<Record<string, string | null>> } | null>(null);
  const [about, setAbout] = useState<{ name: string; took: number | null; refused: boolean } | null>(null);
  /** The plan and its machine before the last size you set. What that one broke and changed is said until the next one. */
  const [base, setBase] = useState<Placed | null>(null);
  /** What the sizes were as you took hold of one. */
  const [begun, setBegun] = useState<Values | null>(null);
  const free = canEdit && (!running || sent !== null);
  const history = useHistory(free);

  const left = useMemo(() => {
    const open = Object.entries(tried).filter(([name, value]) => plan?.sizes.some((size) => size.name === name && size.value !== value));
    return open.length > 0 ? Object.fromEntries(open) : NONE;
  }, [tried, plan]);
  const next = useMemo(() => (plan && left !== NONE ? withSizes(plan, left) : plan), [plan, left]);
  const worked = useWorked(next, whole, base?.plan ?? null);
  const exact = worked?.plan === next ? worked : null;

  const settled = exact?.machine ?? null;

  // For each picture: all but the screws, which go along.
  const was = placed?.machine ?? null;
  const bare = useMemo(() => (plan && whole ? resolvePlan(bareOf(plan)).machine : null), [plan, whole]);
  const shown = useMemo(() => {
    if (left === NONE || !next || !was) return null;
    if (settled) return sized(was, was, settled);
    const quick = whole ? resolvePlan(bareOf(next)).machine : resolveSoFar(next).machine;
    return quick && sized(was, bare ?? was, quick);
  }, [left, next, was, settled, whole, bare]);

  // The helper's work on them: it begins, and it is over.
  if (sent && !sent.began && running) setSent({ ...sent, began: true });
  if (sent?.began && !running) {
    setSent(null);
    // They were refused: the sizes go back to what the plan has.
    if (state?.error) setTried(NONE);
  }
  // While our own work runs another one takes its place.
  const goes = !pulls && canEdit && left !== NONE && (sent ? sent.began && !sameContents(left, sent.sizes) : !running);
  if (goes) {
    const marks = (ids: Iterable<string>) => Object.fromEntries([...ids].map((id) => [id, state?.parts[id]?.mark ?? null]));
    const waiting = Object.entries(sent?.old ?? {}).filter(([id, mark]) => (state?.parts[id]?.mark ?? null) === mark);
    setSent({ sizes: left, began: false, old: { ...Object.fromEntries(waiting), ...marks(shown?.reshaped ?? NOBODY) } });
  }
  const send = useEffectEvent((sizes: Values) => {
    void onSizes(sizes).then((answer) => {
      if (answer !== undefined) return;
      setSent(null);
      setTried(NONE);
    });
  });
  // By the sizes alone: while our own work runs, the next one counts as begun before this is heard.
  const going = sent?.sizes;
  useEffect(() => {
    if (going) send(going);
  }, [going]);

  const values = useMemo(() => Object.fromEntries((next?.sizes ?? []).map((size) => [size.name, size.value])), [next]);
  const set = (name: string, asked: number, done: boolean) => {
    const size = plan?.sizes.find((one) => one.name === name);
    if (!plan || !size) return;
    const limited = Math.min(size.max, Math.max(size.min, asked));
    const real = realValue(withSizes(plan, left), name, limited);
    const asks = real !== null && withSizes(plan, { ...left, [name]: real });
    // One the machine can't stand with changes nothing.
    const stands = asks && (whole ? resolvePlan(bareOf(asks)) : resolveSoFar(asks)).machine !== null;
    const value = stands ? real : values[name]!;
    const from = begun ?? values;
    setPulls(!done);
    setTried((was) => ({ ...was, [name]: value }));
    setAbout({ name, took: stands && value !== limited ? value : null, refused: !stands });
    if (!begun) {
      setBase(placed);
      if (!done) onBegin();
    }
    setBegun(done ? null : from);
    if (done && from[name] !== value) history.record(SIZES, from, { ...from, [name]: value }, { alone: true });
  };
  /** Puts all sizes to these at once. */
  const put = (next: Values) => {
    setTried(next);
    setAbout(null);
    setBase(null);
  };
  useEffect(() => history.follow(SIZES, (next) => put(next as Values)));
  useUndoKeys(history);
  const designed = plan ? Object.fromEntries(plan.sizes.map(({ name, value }) => [name, state?.designed[name] ?? value])) : NONE;
  const reset =
    !free || begun || sameContents(designed, values)
      ? null
      : () => {
          history.record(SIZES, values, designed, { alone: true });
          put(designed);
        };
  // Kinora changed them, or a size was refused: a step that doesn't fit what stands there now waits until it does again.
  const own = plan && left === NONE && !sent ? values : null;
  const [known, setKnown] = useState(own);
  if (own && own !== known) {
    setKnown(own);
    if (known && !sameContents(known, own)) history.found(SIZES, own);
  }
  // Another step of the work has other sizes.
  const [step, setStep] = useState(state?.step);
  if (step !== state?.step) {
    setStep(state?.step);
    setTried(NONE);
    setSent(null);
    history.forgetModule();
    setAbout(null);
    setBase(null);
  }

  const reshaped = shown?.reshaped ?? NOBODY;
  /** The parts that wait for their new shape, as the page shows them: those the size changes, and those that still have the shape from before. */
  const parts = useMemo(() => {
    const all = state?.parts ?? {};
    const waits = [...new Set([...reshaped, ...Object.entries(sent?.old ?? {}).flatMap(([id, mark]) => ((all[id]?.mark ?? null) === mark ? [id] : []))])].filter((id) => all[id]?.mark);
    return waits.length === 0 ? all : { ...all, ...Object.fromEntries(waits.map((id) => [id, { ...all[id]!, state: "waiting" as const, mark: null }])) };
  }, [state?.parts, reshaped, sent?.old]);

  const machine = shown?.machine ?? was;
  const swaps = useMemo(() => (base?.machine && machine ? swappedIn(base.machine, machine) : []), [base, machine]);
  const shownSizes: SizesShown = { values, set, history, reset, about: about && { ...about, swaps }, broken: about && worked && worked.was === base?.plan ? worked.broken : NOTHING };
  return {
    ...shownSizes,
    /** The machine as it stands with them. */
    machine,
    parts,
    pulls,
    /** Their work runs right now: it isn't Kinora's, and you may go on. */
    runs: sent !== null,
    sums: worked?.worked?.sums ?? null,
    measured: worked?.worked?.measured ?? null,
    reach: worked?.worked?.reach,
  };
}
