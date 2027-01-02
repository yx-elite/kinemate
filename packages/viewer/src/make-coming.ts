import { stageOutline } from "@kinemate/design/tokens";
import { Color, Group, InstancedBufferAttribute, InstancedMesh, ShaderMaterial } from "three";
import { geometryOf, meshOfBlocks } from "./make-blocks.ts";
import { BODY, GHOST, LINES, type MakeBuild, type MakeEntry, OUT, standAt } from "./make-build.ts";
import { lineLook, seenAll } from "./make-lines.ts";
import { type Drawn, type MakeShownPart, PLANNED, REST, write } from "./make-parts.ts";
import type { Paper } from "./make-seen.ts";
import { inked } from "./styles/outline.ts";
import { PLANNED_FRAGMENT, PLANNED_VERTEX } from "./styles/shaders.ts";

/** What fades lies over what is whole. */
const FADES = 1;
/** How much there is of the faces of a planned part that you will see through, such as a glass guard. They hide nothing. */
const CLEAR = 0.3;
/** A planned part is there for the lines behind it until the real one is home, though its faces are gone: so none shows for a moment only. */
const HOLDS = 0.002;
const FACES = { light: { face: inked(stageOutline.light.face) }, dark: { face: inked(stageOutline.dark.face) } };
/** Between a part and what the last picture showed of it there is a difference from this on. */
const SAME = 1e-4;

/** A copy on its way: what it is drawn with, and how it stood in the last picture. */
type Flight = { entry: MakeEntry; copy: number; home: readonly [x: number, y: number, z: number]; was: Float32Array };
type Flights = { drawn: Drawn; ghost: Ghost | null; own: Flight[] };
/** A part at its places as it is planned: a drawing of it, whose faces hide what is behind. Those that are `whole`, and those that `fade`. */
type Ghost = { whole: InstancedMesh; fades: InstancedMesh; seen: InstancedBufferAttribute; /** How much of its faces there is at most, and whether they hide what is behind. */ most: number };

/**
 * The parts of a machine as they come in, one after the other. Until then only a drawing of each shows, at its place. Where all stand is worked
 * out anew from the moment alone, and for each picture only numbers are written: nothing is made.
 * `home` puts a part back where it belongs, and `clear` hears that some copies of it are partly there.
 */
export function createComing(there: { value: number }, paper: Paper, still: boolean, { drawnOf, home, clear }: { drawnOf: (id: string) => Drawn | null; home: (drawn: Drawn) => void; clear: (drawn: Drawn) => void }) {
  const group = new Group();
  group.visible = false;
  let build: MakeBuild | null = null;
  let parts: readonly MakeShownPart[] = [];
  let all: Flights[] = [];
  let ghosts = new Map<string, Ghost>();
  let bound = false;
  const now = new Float32Array(4);

  const strength = { value: PLANNED };
  const looks = { solid: { ...lineLook("drawing", there), strength }, clear: { ...lineLook("drawing", there, { bare: true }), strength } };
  const colours = { uFace: { value: new Color() }, uGround: paper.uPaper };
  const material = (whole: boolean) =>
    // Pushed back a hair, as a real part is, so what comes to the same place lies clean on top.
    new ShaderMaterial({ vertexShader: PLANNED_VERTEX, fragmentShader: PLANNED_FRAGMENT, uniforms: colours, defines: whole ? { KM_WHOLE: "" } : {}, toneMapped: false, transparent: !whole, depthWrite: whole, polygonOffset: true, polygonOffsetFactor: 1.5, polygonOffsetUnits: 2 });
  const faces = { whole: material(true), fades: material(false) };

  function dropGhost({ whole, fades }: Ghost) {
    whole.geometry.dispose();
    for (const mesh of [whole, fades]) {
      mesh.removeFromParent();
      mesh.dispose();
    }
  }
  function dropGhosts() {
    for (const ghost of ghosts.values()) dropGhost(ghost);
    ghosts = new Map();
  }

  /** The drawing of `part`, from the blocks it is planned with. */
  function ghostOf(part: MakeShownPart): Ghost {
    const shape = geometryOf(meshOfBlocks(part.blocks));
    const seen = seenAll(part.copies.length);
    shape.setAttribute("seen", seen);
    const whole = new InstancedMesh(shape, faces.whole, part.copies.length);
    part.copies.forEach(({ place }, copy) => write(whole.instanceMatrix.array, copy, REST, place));
    const fades = new InstancedMesh(shape, faces.fades, 0);
    Object.assign(fades, { instanceMatrix: whole.instanceMatrix, count: whole.count, renderOrder: FADES });
    for (const mesh of [whole, fades]) mesh.frustumCulled = false;
    Object.assign(whole.userData, { line: part.through ? looks.clear : looks.solid, hides: !part.through });
    group.add(whole, fades);
    return { whole, fades, seen, most: part.through ? CLEAR : 1 };
  }

  /** Lets go of every part: each is home again, and whole. */
  function leave() {
    for (const { drawn } of all) {
      if (drawnOf(drawn.look.id) !== drawn) continue;
      drawn.seen.array.fill(1);
      drawn.seen.needsUpdate = true;
      drawn.partly = false;
      home(drawn);
      clear(drawn);
    }
    all = [];
  }

  /** Finds what each copy is drawn with now. */
  function bind() {
    leave();
    bound = true;
    if (!build) return;
    const entries = new Map(build.entries.map((entry) => [entry.copy, entry]));
    for (const part of parts) {
      const drawn = drawnOf(part.id);
      const own = part.copies.flatMap(({ id, place }, copy): Flight[] => {
        const entry = entries.get(id);
        if (!entry) return [];
        if (drawn) write(drawn.solid.instanceMatrix.array, copy, REST, place);
        return [{ entry, copy, home: [place[3]!, place[7]!, place[11]!], was: new Float32Array(4).fill(-1) }];
      });
      if (!drawn || own.length === 0) continue;
      const planned = own.some(({ entry }) => !entry.small);
      if (planned && !ghosts.has(part.id)) ghosts.set(part.id, ghostOf(part));
      all.push({ drawn, ghost: ghosts.get(part.id) ?? null, own });
    }
  }

  /** Stands the copies of one part as they are at `seconds`. Says whether any of them moved. */
  function stand({ drawn, ghost, own }: Flights, seconds: number): boolean {
    const { array: places } = drawn.solid.instanceMatrix;
    const { array: seen } = drawn.seen;
    let [went, moved, planned, partly, whole, fades] = [false, false, false, false, false, false];
    for (const { entry, copy, home: at, was } of own) {
      standAt(entry, seconds, still, now);
      const changed = now[GHOST] !== was[GHOST] || now[BODY] !== was[BODY] || now[OUT] !== was[OUT];
      if (now[BODY]! > 0 && now[BODY]! < 1) partly = true;
      if (Math.abs(now[OUT]! - was[OUT]!) > SAME) {
        const { way } = entry.out && seconds < entry.from ? entry.out : entry;
        for (let k = 0; k < 3; k++) places[copy * 16 + 12 + k] = at[k]! + way[k]! * now[OUT]!;
        moved = true;
      }
      if (now[BODY] !== was[BODY] || now[LINES] !== was[LINES]) {
        seen[copy * 2] = now[BODY]!;
        seen[copy * 2 + 1] = now[LINES]!;
        went = true;
      }
      if (ghost && changed) {
        const home = now[BODY] === 1 && now[GHOST] === 0;
        ghost.seen.array[copy * 2] = Math.max(now[GHOST]! * ghost.most, home ? 0 : HOLDS);
        ghost.seen.array[copy * 2 + 1] = now[GHOST]!;
        planned = true;
      }
      if (ghost) {
        const there = ghost.seen.array[copy * 2]!;
        if (there === 1) whole = true;
        else if (there > 0) fades = true;
      }
      was.set(now);
    }
    if (moved) {
      drawn.solid.instanceMatrix.needsUpdate = true;
      drawn.solid.boundingSphere = null;
    }
    if (went) drawn.seen.needsUpdate = true;
    if (planned) ghost!.seen.needsUpdate = true;
    if (ghost) {
      // Its lines and what it hides are drawn with the first of the two.
      ghost.whole.visible = whole || fades;
      ghost.fades.visible = fades;
    }
    if (drawn.partly !== partly) {
      drawn.partly = partly;
      clear(drawn);
    }
    return went || moved || planned;
  }

  return {
    /** The outlines. Add it beside the parts. */
    group,
    /** Shows how the machine goes together, or nothing of it. */
    play(next: MakeBuild | null) {
      if (next === build) return;
      build = next;
      bound = false;
      group.visible = next !== null;
      if (next) return;
      leave();
      dropGhosts();
    },
    /** The parts of the machine are these now. */
    parts(next: readonly MakeShownPart[]) {
      if (next === parts) return;
      const blocks = new Map(parts.map((part) => [part.id, part]));
      for (const part of next) {
        const before = blocks.get(part.id);
        if (before?.blocks === part.blocks && before.copies === part.copies) continue;
        const ghost = ghosts.get(part.id);
        if (ghost) dropGhost(ghost);
        ghosts.delete(part.id);
      }
      parts = next;
      bound = false;
    },
    /** Somebody else moved the parts: they stand as they should with the next picture. */
    again() {
      bound = false;
    },
    /** Stands everything as it is at `seconds`. Says whether anything changed. */
    at(seconds: number): boolean {
      const fresh = !bound;
      if (fresh) bind();
      let went = fresh;
      for (const one of all) if (stand(one, seconds)) went = true;
      return went;
    },
    /** The faces of what is planned, `solid` of the way from the paper the drawing is on, 0 to 1. */
    paint(dark: boolean, solid: number) {
      const { face } = FACES[dark ? "dark" : "light"];
      colours.uFace.value.lerpColors(paper.uPaper.value, face, solid);
    },
    dispose() {
      dropGhosts();
      faces.whole.dispose();
      faces.fades.dispose();
    },
  };
}
