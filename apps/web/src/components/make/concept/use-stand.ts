"use client";

import { atRest, type Blocked, blockedOn, handOver, type Mechanism, type Play, type Stand, wayOf } from "@kinemate/make/concept";
import { along, type ConceptIdea } from "@kinemate/schema";
import { useEffect, useRef, useState } from "react";
import { lessMotion } from "@/lib/glide";
import { useCycle } from "../use-cycle";
import { createNow } from "../use-now";
import { useMechanism } from "./use-mechanism";

/** How long a movement takes that you ask for with its button, in ms. */
const MOVES_MS = 900;

/**
 * How the sketch stands: played through its cycle, or moved by hand. Every stop asks the same program the checks ask. While it moves, `live` has it for
 * each picture, and `stand` follows some times a second, for the words beside it.
 */
export function useStand(mechanism: Mechanism | null, play: Play | null) {
  const long = play?.seconds ?? 0;
  const [live] = useState(() => createNow<Stand | null>(null));
  const cycle = useCycle({ of: play, long, shown: true, pose: (seconds) => play && live.set(play.at(seconds)) });
  /** Where your buttons brought it, and what stopped the last one. Null while it follows the cycle. */
  const [own, setOwn] = useState<Stand | null>(null);
  const [glides, setGlides] = useState(false);
  const [stopped, setStopped] = useState<Blocked | null>(null);
  const moving = useRef(0);
  useEffect(() => () => cancelAnimationFrame(moving.current), []);

  const follow = play && long > 0 ? play.at(cycle.at) : mechanism && atRest(mechanism);
  // Your own place may name a joint that is gone by now.
  const stand = own && mechanism && mechanism.joints.every(({ id }) => id in own.values) ? own : follow;
  const moves = cycle.playing || glides;

  const halt = () => {
    cancelAnimationFrame(moving.current);
    setGlides(false);
  };
  const release = () => {
    halt();
    setOwn(null);
    setStopped(null);
  };
  const move = (id: string) => {
    const joint = mechanism?.joints.find((one) => one.id === id);
    const now = moves ? live.now() : stand;
    if (!mechanism || !joint || !now) return;
    halt();
    cycle.setPlaying(false);
    const { to } = wayOf(joint, now);
    const from = now.values[id] ?? 0;
    const why = blockedOn(mechanism, now, id, to);
    const end = why ? (why.at ?? from) : to;
    const stands = (value: number): Stand => ({ ...now, values: { ...now.values, [id]: value } });
    setStopped(null);
    const began = performance.now();
    const time = lessMotion() ? 0 : MOVES_MS * Math.min(1, Math.abs(end - from) / Math.abs(to - from || 1) + 0.2);
    let told = 0;
    const step = (at: number) => {
      const share = time === 0 ? 1 : Math.min(1, Math.max(0, at - began) / time);
      const next = stands(from + (end - from) * along(share, "smooth"));
      live.set(next);
      if (share === 1 || at - told > 60) {
        told = at;
        setOwn(next);
      }
      if (share < 1) moving.current = requestAnimationFrame(step);
      else {
        setGlides(false);
        setStopped(why);
      }
    };
    live.set(now);
    setOwn(now);
    setGlides(true);
    moving.current = requestAnimationFrame(step);
  };
  /** The grip takes the product, or sets it down on what is under it. */
  const grip = (product: string, by: string) => {
    if (!mechanism || !stand) return;
    halt();
    cycle.setPlaying(false);
    const holds = stand.held[product]?.by === by;
    const places = mechanism.bodies.filter((body) => body.kind === "place" || (body.kind === "frame" && body.boxes.length + body.rounds.length > 0)).map((body) => handOver(mechanism, stand, product, body.id));
    const given = holds ? (places.find((one) => "stand" in one) ?? places[0]) : handOver(mechanism, stand, product, by);
    if (!given) return;
    if ("stand" in given) setOwn(given.stand);
    else if (!own) setOwn(stand);
    setStopped("stand" in given ? null : given);
  };
  return {
    stand,
    live: moves ? live : null,
    stopped,
    move,
    grip,
    reset: () => (release(), cycle.go(0)),
    cycle: {
      ...cycle,
      setPlaying: (on: boolean) => (release(), cycle.setPlaying(on)),
      go: (seconds: number) => (release(), cycle.go(seconds)),
    },
  };
}

/** A sketch that plays by itself, over and over. Where less motion is asked for, it stands in the middle of its work. */
export function useShowing(idea: ConceptIdea | null) {
  const { mechanism, worked } = useMechanism(idea, {});
  const { stand, live, cycle } = useStand(mechanism, worked?.play ?? null);
  const long = worked?.play.seconds ?? 0;
  const start = useRef(() => undefined as void);
  useEffect(() => {
    start.current = () => (lessMotion() ? cycle.go(long * 0.35) : cycle.setPlaying(true));
  });
  useEffect(() => {
    if (long > 0) start.current();
  }, [long]);
  return { mechanism, worked, stand, live };
}
