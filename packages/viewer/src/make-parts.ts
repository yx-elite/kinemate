import { stageCompare } from "@kinemate/design/tokens";
import { Color, Group, InstancedBufferAttribute, InstancedMesh, Matrix4, MeshStandardMaterial } from "three";
import { geometryOf, type MakeBlock, type MakeMesh, meshOfBlocks } from "./make-blocks.ts";
import { createComing } from "./make-coming.ts";
import { faultLook, lineLook, onlyLinesOf, seenAll } from "./make-lines.ts";
import { castSeen, newPaper, onlySeen } from "./make-seen.ts";
import type { PartIndex, Piece } from "./part-index.ts";
import { FADE_MS } from "./see-through.ts";
import type { LineLook } from "./styles/lines.ts";
import { easeInOut } from "./views.ts";

/** A place in space: 3 rows of 4, row after row, for x, y, z and the way there, in mm. The same as `Matrix` of `@kinemate/make`. */
export type MakePlace = readonly number[];
/** One copy of a part, and where it stands at rest. */
export type MakeCopy = { id: string; place: MakePlace };
/**
 * A part as the page shows it. Its blocks are drawn while it is a "block" or "drawing", and its `mesh` once it is
 * "ready". One with a "fault" shows its mesh if it has one. `colour` is a hex colour from the design tokens.
 */
export type MakeShownPart = {
  id: string;
  name: string;
  colour: string;
  /** How metal it is (0 to 1), and how rough, from mirror (0) to matt (1). */
  metal: number;
  rough: number;
  /** You see through it, such as the product. */
  through?: boolean;
  state: "block" | "drawing" | "ready" | "fault";
  blocks: readonly MakeBlock[];
  mesh: MakeMesh | null;
  copies: readonly MakeCopy[];
};
/** How far each copy is from its place at rest now, by its id. One that isn't in it is at rest. */
export type MakeMoves = Readonly<Record<string, MakePlace>>;

/** A block: matt, and its colour this far on the way to white. On a dark stage it goes to the grey of clay a little and is less `bright`, as a white block there would dazzle. */
const DRAFT = { rough: 0.92, white: { light: 0.11, dark: 0.03 }, clay: { light: 0, dark: 0.3 }, bright: { light: 1, dark: 0.62 } } as const;
/** While its part is drawn, a block goes this much lighter and darker once every `seconds`. */
const PULSE = { body: 0.13, seconds: 2.4 };
/** How strong the lines are of what is only planned, as a drawing or as a block: a little quieter than the machine in the outline style. */
export const PLANNED = 0.8;
/** How strong the edges of a real part are. */
const CREASE = { light: 0.3, dark: 0.34 };
/** How much of a see-through part shows. */
const THROUGH = 0.42;
/** The order things are drawn in, later ones over the others: what fades lies over what takes its place, and see-through parts over both. */
const ORDER = { fading: 1, through: 3 };

type Look = Pick<MakeShownPart, "id" | "colour" | "metal" | "rough" | "through" | "state">;
/** A part as it is drawn: its body and its edges, for all its copies at once. */
export type Drawn = { from: MakeMesh | readonly MakeBlock[]; draft: boolean; solid: InstancedMesh; paint: MeshStandardMaterial; /** How its lines look, and those of its faults, if it has any. */ line: LineLook; edges: Float32Array; faults: { mesh: InstancedMesh; seen: InstancedBufferAttribute } | null; /** How much of its lines shows while its shape changes. */ inks: number; copies: readonly MakeCopy[]; look: Look; /** How much of each copy is seen, and whether one of them is only partly there. */ seen: InstancedBufferAttribute; partly: boolean };
/**
 * A part on the stage. While one shape hands over to another, both are drawn: `top` fades over the other, which
 * stays whole beneath, so the part never gets thinner on the way. `from` is how much of it showed at the start.
 */
type Shown = { part: MakeShownPart; now: Drawn | null; old: Drawn | null; since: number; top: "now" | "old"; from: number };

export const REST: MakePlace = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0];
const same = (a: MakePlace, b: MakePlace) => a === b || a.every((value, at) => value === b[at]);

/** Writes `move` after `place` for copy `copy`, as three.js keeps it: column after column. */
export function write(into: ArrayLike<number> & { [at: number]: number }, copy: number, move: MakePlace, place: MakePlace) {
  for (let row = 0; row < 3; row++)
    for (let column = 0; column < 4; column++) {
      const [a, b, c] = [move[row * 4]!, move[row * 4 + 1]!, move[row * 4 + 2]!];
      into[copy * 16 + column * 4 + row] = a * place[column]! + b * place[4 + column]! + c * place[8 + column]! + (column === 3 ? move[row * 4 + 3]! : 0);
    }
  into[copy * 16 + 15] = 1;
}

/** Whether the shape of a part is its blocks, and what it is made from. */
const shapeOf = (part: MakeShownPart) => (part.mesh && (part.state === "ready" || part.state === "fault") ? { draft: false, from: part.mesh } : { draft: true, from: part.blocks });
const sameShape = (drawn: Drawn, { draft, from }: ReturnType<typeof shapeOf>) => drawn.draft === draft && (drawn.from === from || (draft && JSON.stringify(drawn.from) === JSON.stringify(from)));

/**
 * The parts of a machine that is being made, in mm, each drawn once for all its copies. Hand it new parts as often
 * as you like: only what changed is made again. `still` is someone who asked for less motion: shapes change at once.
 */
export function createMakeParts(startsDark: boolean, still: boolean) {
  const [solids, fading, faults] = [new Group(), new Group(), new Group()];
  /** All that stands on the floor, and rises out of it. */
  const stands = new Group().add(solids, fading, faults);
  stands.matrixAutoUpdate = false;
  const group = new Group().add(stands);
  /** How much of the machine's lines there is. */
  const there = { value: 1 };
  const paper = newPaper();
  let risen = 1;
  const shown = new Map<string, Shown>();
  const cast = castSeen();
  /** How the parts come in, while that plays. */
  const coming = createComing(there, paper, still, { drawnOf: (id) => shown.get(id)?.now ?? null, home: (drawn) => place(drawn), clear: clearOf });
  stands.add(coming.group);
  /** Parts that left the machine and still fade. */
  let gone: Shown[] = [];
  let spare: Drawn[] = [];
  let moves: MakeMoves = {};
  let marked: ReadonlySet<string> = new Set();
  let dark = startsDark;
  const [white, clay] = [new Color(1, 1, 1), new Color(stageCompare.clay.dark)];
  const mode = () => (dark ? "dark" : "light");

  /** Stands the copies of `drawn` where the moves have them. With `only`, just those. Says whether any moved. */
  function place(drawn: Drawn, only?: ReadonlySet<string>): boolean {
    let went = false;
    const { instanceMatrix } = drawn.solid;
    drawn.copies.forEach(({ id, place: rest }, copy) => {
      if (only && !only.has(id)) return;
      write(instanceMatrix.array, copy, moves[id] ?? REST, rest);
      went = true;
    });
    if (!went) return false;
    instanceMatrix.needsUpdate = true;
    drawn.solid.boundingSphere = null;
    return true;
  }

  /** Where the parts that are being drawn are in their pulse, from -1 to 1, by their ids, and when it began. Each starts from the colour of its block, so none jumps. */
  const beats = new Map<string, { began: number; at: number }>();
  /** Gives `drawn` its colours. */
  function paint(drawn: Drawn) {
    const { paint: own, look, draft } = drawn;
    const beat = (draft && beats.get(look.id)?.at) || 0;
    own.color.set(look.colour);
    if (draft) own.color.lerp(clay, DRAFT.clay[mode()]).lerp(white, DRAFT.white[mode()]).multiplyScalar(DRAFT.bright[mode()] * (1 + PULSE.body * beat));
    own.metalness = draft ? 0 : look.metal;
    own.roughness = draft ? DRAFT.rough : look.rough;
    own.depthWrite = !look.through;
    ink(drawn);
    fault(drawn);
  }
  /** Gives its lines their strength: on a real part the edges are a crease, on a block they are the lines of a drawing. */
  const ink = ({ line, draft, inks }: Drawn) => void (line.strength.value = (draft ? PLANNED : CREASE[mode()]) * inks);

  /** Draws the edges of its copies that have a fault, also through what stands in front of them. */
  function fault(drawn: Drawn) {
    const bad = drawn.copies.map(({ id }) => drawn.look.state === "fault" || marked.has(id));
    if (!bad.includes(true)) {
      if (drawn.faults) drawn.faults.mesh.visible = false;
      return;
    }
    if (!drawn.faults) {
      const seen = seenAll(drawn.copies.length);
      drawn.faults = { mesh: onlyLinesOf(drawn.edges, drawn.solid.instanceMatrix, seen, faultLook()), seen };
      faults.add(drawn.faults.mesh);
    }
    const { mesh, seen } = drawn.faults;
    mesh.visible = true;
    bad.forEach((is, copy) => (seen.array[copy * 2 + 1] = is ? 1 : 0));
    seen.needsUpdate = true;
  }

  function make(part: MakeShownPart): Drawn {
    const { draft, from } = shapeOf(part);
    const mesh = draft ? meshOfBlocks(part.blocks) : part.mesh!;
    const shape = geometryOf(mesh);
    // Pushed back a hair, so the edges, the lime mark and what fades lie clean on top.
    const own = onlySeen(new MeshStandardMaterial({ polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 }), paper);
    const seen = seenAll(part.copies.length);
    shape.setAttribute("seen", seen);
    const solid = new InstancedMesh(shape, own, part.copies.length);
    solid.frustumCulled = false;
    solid.customDepthMaterial = cast;
    solid.receiveShadow = true;
    solid.userData.part = part.id;
    shape.computeBoundingSphere();
    const line = lineLook(draft ? "drawing" : "crease", there, { bare: Boolean(part.through) });
    solid.userData.line = line;
    const drawn: Drawn = { from, draft, solid, paint: own, line, edges: mesh.edges, faults: null, inks: 1, copies: part.copies, look: part, seen, partly: false };
    place(drawn);
    paint(drawn);
    solids.add(solid);
    return drawn;
  }

  function drop(drawn: Drawn | null) {
    if (!drawn) return;
    drawn.solid.removeFromParent();
    drawn.solid.geometry.dispose();
    drawn.paint.dispose();
    drawn.solid.dispose();
    drawn.faults?.mesh.removeFromParent();
    drawn.faults?.mesh.geometry.dispose();
  }

  /** Has the graphics chip blend `drawn` while you see through any of it. */
  function clearOf({ paint: own, partly }: Drawn) {
    const clear = own.opacity < 1 || partly;
    if (own.transparent === clear) return;
    own.transparent = clear;
    own.needsUpdate = true;
  }

  /** Draws `drawn` this much: its body, its edges, whether it lies over another, and whether it casts a shadow. Says whether the shadow changed. */
  function show(drawn: Drawn, body: number, line: number, over: boolean, casts: boolean): boolean {
    const { solid, paint: own, look } = drawn;
    const through = Boolean(look.through);
    own.opacity = body * (through ? THROUGH : 1);
    clearOf(drawn);
    own.polygonOffset = !over;
    solid.renderOrder = through ? ORDER.through : over ? ORDER.fading : 0;
    // What you see through, or what fades, hides no line.
    solid.userData.hides = !through && body === 1;
    drawn.inks = line;
    ink(drawn);
    const cast = casts && !through;
    if (solid.castShadow === cast) return false;
    solid.castShadow = cast;
    return true;
  }

  /** Draws one part as far as it has come at `now`. Says whether the shadow changed. */
  function dress(one: Shown, now: number): { shadow: boolean; done: boolean } {
    const t = Math.min(1, (now - one.since) / FADE_MS);
    const share = easeInOut(Math.max(0, t));
    const top = one.top === "now" ? one.from + (1 - one.from) * share : one.from * (1 - share);
    const alone = !one.now || !one.old;
    // What stays whole casts the shadow: one that fades would throw the other into the dark. Alone, it does for the half it is mostly there.
    const casts = alone ? top > 0.5 : false;
    let shadow = false;
    if (one.now) shadow = show(one.now, one.top === "now" ? top : 1, share, one.top === "now" && !alone, one.top === "now" ? casts : true) || shadow;
    if (t === 1 && one.old) {
      shadow = one.old.solid.castShadow || shadow;
      drop(one.old);
      one.old = null;
      // Alone now: as one that came whole.
      if (one.now) shadow = show(one.now, 1, 1, false, true) || shadow;
    } else if (one.old) shadow = show(one.old, one.top === "old" ? top : 1, 1 - share, one.top === "old", one.top === "old" ? casts : true) || shadow;
    return { shadow, done: t === 1 };
  }

  /** How much of what fades shows now. */
  const topNow = (one: Shown, now: number) => {
    const share = easeInOut(Math.min(1, (now - one.since) / FADE_MS));
    return one.top === "now" ? one.from + (1 - one.from) * share : one.from * (1 - share);
  };
  /** The parts that still change, and the ones that pulse. */
  const changing = new Set<Shown>();
  const began = (now: number) => (still ? now - FADE_MS : now);

  /** Puts `part` on the stage, or what changed of it. */
  function put(part: MakeShownPart, now: number, atOnce: boolean) {
    const one = shown.get(part.id);
    if (part.state !== "drawing") beats.delete(part.id);
    else if (!beats.has(part.id)) beats.set(part.id, { began: now, at: 0 });
    if (!one) {
      const fresh: Shown = { part, now: make(part), old: null, since: atOnce ? now - FADE_MS : began(now), top: "now", from: 0 };
      shown.set(part.id, fresh);
      changing.add(fresh);
      return;
    }
    const was = one.now!;
    const before = one.part;
    one.part = part;
    if (sameShape(was, shapeOf(part)) && was.copies.length === part.copies.length) {
      const moved = before.copies !== part.copies;
      Object.assign(was, { copies: part.copies, look: part });
      if (moved) place(was);
      if (one.old && one.old.copies.length === part.copies.length && moved) {
        one.old.copies = part.copies;
        place(one.old);
      }
      paint(was);
    } else {
      const next = make(part);
      const hands = was.draft !== next.draft || (!next.draft && was.from !== next.from);
      const runs = changing.has(one) && now - one.since < FADE_MS;
      if (!hands || (runs && was.draft === next.draft)) {
        // A size that is pulled, or a shape that came again at once: it takes the place of the last one, as far as that had come.
        drop(was);
      } else {
        // A block goes round its part, so it is the one that fades, over the part that stays whole. One that still
        // faded goes on from as far as it was.
        const top = next.draft ? "now" : "old";
        one.from = runs && one.top !== top ? topNow(one, now) : top === "now" ? 0 : 1;
        one.top = top;
        drop(one.old);
        one.old = was;
        one.since = began(now);
        fading.add(was.solid);
      }
      one.now = next;
    }
    changing.add(one);
  }

  /** Takes what changes a step on, to the moment `now`. Says whether that needs a picture, a new shadow, and whether a shape went away. */
  function step(now: number): { went: boolean; shadow: boolean; left: boolean } {
    let [shadow, left] = [false, false];
    const went = changing.size > 0;
    for (const one of changing) {
      const two = one.old;
      const state = dress(one, now);
      shadow = state.shadow || shadow;
      left = (two !== null && one.old === null) || left;
      if (state.done) changing.delete(one);
    }
    gone = gone.filter(({ old }) => old);
    return { went, shadow, left };
  }

  const index: PartIndex = {
    // A number stands on one copy: between two of them it would stand on nothing.
    piecesOf: (id) => {
      const solid = shown.get(id)?.now?.solid;
      return solid && solid.count > 0 ? [{ mesh: solid, copy: 0 }] : [];
    },
    pathOf: ({ mesh }) => mesh.userData.part as string | undefined,
    isPart: (id) => shown.has(id),
    sizes: () => new Map(),
  };

  return {
    /** Add this to the scene: everything in it is in mm. */
    group,
    /** What a click can meet. */
    solids,
    /** The parts by their ids, for the pins and a click. A part's piece is its first copy. */
    index,
    /** Shows `parts`, and nothing else. `atOnce` for a machine that wasn't there before: it doesn't fade in. */
    set(parts: readonly MakeShownPart[], now: number, atOnce: boolean) {
      const ids = new Set(parts.map(({ id }) => id));
      for (const [id, one] of shown) {
        if (ids.has(id)) continue;
        shown.delete(id);
        changing.delete(one);
        const top = one.top === "now" && now - one.since < FADE_MS ? topNow(one, now) : 1;
        drop(one.old);
        const left: Shown = { part: one.part, now: null, old: one.now, since: began(now), top: "old", from: top };
        fading.add(one.now!.solid);
        gone.push(left);
        changing.add(left);
      }
      for (const id of beats.keys()) if (!ids.has(id)) beats.delete(id);
      for (const part of parts) if (shown.get(part.id)?.part !== part) put(part, now, atOnce);
      step(now);
      coming.parts(parts);
    },
    /** Moves the copies to where `next` has them. Says whether anything moved. */
    pose(next: MakeMoves): boolean {
      const moved = new Set<string>();
      for (const id of new Set([...Object.keys(next), ...Object.keys(moves)])) if (!same(next[id] ?? REST, moves[id] ?? REST)) moved.add(id);
      moves = next;
      if (moved.size === 0) return false;
      let went = false;
      for (const { now, old } of [...shown.values(), ...gone]) for (const drawn of [now, old]) if (drawn && place(drawn, moved)) went = true;
      // While they come in, they stand where that has them.
      coming.again();
      return went;
    },
    /** Marks the copies in `ids` as faults. */
    mark(ids: readonly string[]) {
      marked = new Set(ids);
      for (const { now } of shown.values()) if (now) paint(now);
    },
    setDark(next: boolean) {
      dark = next;
      coming.paint(next, paper.uSolid.value);
          for (const { now, old } of [...shown.values(), ...gone]) for (const drawn of [now, old]) if (drawn) paint(drawn);
    },
    step,
    /** How the parts come in. */
    coming,
    /** What colour the paper is the machine is drawn on. */
    paper: paper.uPaper.value,
    /** Has the machine stand as high as `share`, 0 to 1, over the floor at `ground`, and its parts as far turned from paper into solids as `solid`. At 0 there is none of it. */
    rise(share: number, solid: number, ground: number) {
      if (share === risen && paper.uSolid.value === solid) return;
      risen = share;
      const { elements } = stands.matrix;
      // Pressed flat its parts would lie in one plane: a hair of their height keeps the higher ones over the others.
      elements[10] = Math.max(share, 1e-3);
      elements[14] = ground * (1 - elements[10]);
      stands.matrixWorldNeedsUpdate = true;
      stands.visible = share > 0;
      paper.uSolid.value = there.value = solid;
      coming.paint(dark, solid);
    },
    /** Whether a part is being drawn, and so pulses. */
    get pulses() {
      return beats.size > 0 && !still;
    },
    /** The pulse of the parts that are being drawn, for the moment `now`. */
    pulse(now: number) {
      for (const [id, beat] of beats) {
        beat.at = Math.sin((2 * Math.PI * (now - beat.began)) / 1000 / PULSE.seconds);
        const drawn = shown.get(id)?.now;
        if (drawn) paint(drawn);
      }
    },
    /**
     * One thing of each kind this ever draws, for the graphics chip to make its shaders before they are needed. A
     * shader stays made while something uses it, so these stay until `dispose`.
     */
    spares() {
      const made: Drawn[] = [false, true].map((clear) => {
        const spare = make({ id: "", name: "", colour: "white", metal: 0, rough: 1, through: clear, state: "block", blocks: [{ shape: "box", from: [0, 0, 0], to: [1, 1, 1] }], mesh: null, copies: [{ id: "", place: REST }] });
        show(spare, 1, 1, false, true);
        return spare;
      });
      const held = new Group().add(...made.map(({ solid }) => solid));
      spare = made;
      return { group: held, drop: () => made.forEach(drop) };
    },
    /** Every copy of the part `id` as it is drawn now, also what fades of it. */
    allOf(id: string): Piece[] {
      const one = shown.get(id);
      return [one?.now, one?.old].flatMap((drawn) => (drawn ? Array.from({ length: drawn.solid.count }, (_, copy) => ({ mesh: drawn.solid, copy })) : []));
    },
    /** Calls `use` with the shape of each part and the place at rest of each of its copies. */
    eachAtRest(use: (solid: InstancedMesh, place: Matrix4) => void) {
      const place = new Matrix4();
      for (const { now } of shown.values())
        for (const copy of now?.copies ?? []) {
          write(place.elements, 0, REST, copy.place);
          use(now!.solid, place);
        }
    },
    dispose() {
      for (const { now, old } of [...shown.values(), ...gone]) for (const drawn of [now, old]) drop(drawn);
      spare.forEach(drop);
      coming.dispose();
      cast.dispose();
      shown.clear();
      changing.clear();
      spare = gone = [];
    },
  };
}
