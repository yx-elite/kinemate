import type { MakeReach } from "./make-stage.ts";
import { easeInOut } from "./views.ts";

// How a machine goes together on the stage, as a film: where each copy is at any moment of it follows from that moment
// alone. So it plays forwards, backwards and by a slider, and nothing has to be remembered.

/**
 * One copy on its way in, in seconds of the film: at `from` it starts to show, clear of the machine, `far` mm out along `way`.
 * At `slides` it is solid and goes, and at `home` it is there. With `far` 0 it has no way in and shows at its place.
 * One that nobody has made yet has `NEVER` for all three: its outline stands at its place.
 */
export type MakeEntry = { /** It was there all the while and only goes to another place: it is whole on the way. */ glides?: boolean; /** It stood there before. It goes out to `far` mm along `way` from `from` to `gone`, and has faded at `hidden`: then only its outline is left. */ out?: { way: readonly [x: number, y: number, z: number]; far: number; from: number; gone: number; hidden: number }; copy: string; way: readonly [x: number, y: number, z: number]; far: number; /** A screw or a washer, which has no outline before it comes. */ small: boolean; from: number; slides: number; home: number };
export const NEVER = Infinity;
/** All of them, how long the film is, and the room the parts take while they stand clear, in mm. */
export type MakeBuild = { entries: readonly MakeEntry[]; long: number; reach: MakeReach | null; /** It is no film: it goes on while the machine is made, and its seconds are the clock's. */ live?: boolean };

const share = (now: number, from: number, to: number) => (to > from ? Math.min(1, Math.max(0, (now - from) / (to - from))) : now >= to ? 1 : 0);
/** Soft at both ends. */
export const soft = (t: number) => t * t * (3 - 2 * t);

/** Where the numbers of one copy are in what `standAt` writes: how far out it is in mm, and how much of its body, of its edges and of its outline at home shows. */
export const [OUT, BODY, LINES, GHOST] = [0, 1, 2, 3];

/** From where to where on a part's way home its drawing goes, as shares of the time it takes. By the end it is home but for a hair. */
const FITS = [0.25, 0.8] as const;

/**
 * Writes how the copy of `entry` stands at `now`: first its edges, then its body, clear of the machine, then home.
 * `still` is someone who asked for less motion: it only fades in at its place. Nothing new is made, as this runs for every copy and picture.
 */
export function standAt(entry: MakeEntry, now: number, still: boolean, into: Float32Array): void {
  const shows = share(now, entry.from, entry.slides);
  const gone = share(now, entry.slides, entry.home);
  // Quick at first, then a soft stop.
  into[OUT] = still ? 0 : entry.far * (1 - gone) ** 3;
  into[LINES] = soft(Math.min(1, shows * 1.8));
  into[BODY] = soft(Math.max(0, (shows - 0.3) / 0.7));
  if (entry.glides) {
    into[OUT] = still ? 0 : entry.far * (1 - share(now, entry.slides, entry.home)) ** 3;
    into[BODY] = into[LINES] = 1;
    into[GHOST] = 0;
    return;
  }
  if (entry.out && now < entry.from) {
    const { far, from, gone: clear, hidden } = entry.out;
    into[OUT] = still ? 0 : far * easeInOut(share(now, from, clear));
    into[BODY] = into[LINES] = 1 - soft(share(now, clear, hidden));
    // Its drawing comes once it is half way out.
    into[GHOST] = entry.small ? 0 : soft(share(now, (from + clear) / 2, hidden));
    return;
  }
  if (entry.small) into[GHOST] = 0;
  else if (entry.far > 0 && !still) {
    into[GHOST] = 1 - soft(share(gone, FITS[0], FITS[1]));
    // Inside its drawing its own edges are hidden: they go as it goes in, and come softly once the drawing is gone.
    into[LINES] = into[LINES]! * (1 - soft(share(gone, 0, FITS[0]))) + soft(share(gone, FITS[1], 1));
  } else into[GHOST] = 1 - soft(shows);
}

/** One view of the plan's drawing, in mm on its own face. `lines` are pairs of end points, 6 numbers each, for each kind of line, and `bodies` the triangles of what has a face, 9 numbers each. `by` is how far its 0 stands from that of the top view on the sheet. */
export type MakeSheetView = { id: "front" | "side" | "top"; by: readonly [x: number, y: number]; from: readonly [x: number, y: number]; to: readonly [x: number, y: number]; lines: Readonly<Record<SheetLine, Float32Array>>; bodies: Float32Array };
export type SheetLine = "body" | "detail" | "product" | "far";
/** Where a drawing stands in the view's box: where the 0 of its top view is and how big a mm is, both in pixels, and how high the floor is, in mm. */
export type MakePaper = { zero: readonly [x: number, y: number]; scale: number; ground: number };
/** The drawing as the page shows it, and its views. */
export type MakeSheet = MakePaper & { views: readonly MakeSheetView[] };

/**
 * When the drawing becomes the machine, in seconds: its words go, its front and side view stand up as the walls behind the machine and go, and
 * its top view stays as the floor. Out of it the machine rises, and the camera comes round from straight above. The grid under it is the
 * floor's own all the while: it only gets quieter for the drawing.
 */
const FOLD = { words: [0.1, 0.28], walls: [0.2, 1.2], leave: [0.7, 1.2], camera: [0.2, 1.85], spread: [0.2, 1.1], rise: [0.8, 1.6], solid: [0.8, 1.25] } as const;
/** When the first part comes, and when the camera is there: the machine stands. */
export const FOLDS: { readonly parts: number; readonly done: number } = { parts: 1.45, done: FOLD.camera[1] };
/** How strong the grid is under the drawing. */
const QUIET = 0.9;
/** How strong the top view stays on the floor while the machine goes together, and how long it takes to go at the end. */
const [FLOOR, GOES] = [0.45, 0.6];

/**
 * How far the drawing is on its way to the machine: the `camera` from above to its usual place, the `walls` up, and how much of them and of the `floor`
 * with the top view there is, how strong the `grid` is and how much of it goes on past the floor's edge (`spread`), how high the machine has
 * risen out of the floor (`rise`), and how far its parts have turned from paper into solids.
 */
export type Folded = { camera: number; walls: number; leave: number; floor: number; grid: number; spread: number; rise: number; solid: number };
export const newFolded = (): Folded => ({ camera: 0, walls: 0, leave: 1, floor: 1, grid: QUIET, spread: 1, rise: 0, solid: 0 });

/** Writes how far it is at `now`. With a `build` its parts come in at `seconds` of it, over the top view. Else all of them rise out of it. */
export function foldAt(now: number, build: Pick<MakeBuild, "long"> | null, seconds: number, into: Folded): void {
  const part = ([from, to]: readonly [number, number]) => share(now, from, to);
  into.camera = easeInOut(part(FOLD.camera));
  into.walls = easeInOut(part(FOLD.walls));
  into.leave = 1 - soft(part(FOLD.leave));
  into.grid = QUIET + (1 - QUIET) * into.camera;
  into.spread = 1 - soft(part(FOLD.spread));
  into.rise = easeInOut(part(FOLD.rise));
  into.solid = soft(part(FOLD.solid));
  into.floor = build ? (1 - (1 - FLOOR) * into.rise) * (1 - soft(share(seconds, build.long - GOES / 2, build.long + GOES / 2))) : 1 - into.solid;
}
/** How much of the drawing's numbers and sizes shows at `now`. They stay on the page. */
export const foldedWords = (now: number) => 1 - soft(share(now, ...FOLD.words));
/** How long the whole film is, with the drawing that folds before it. */
export const filmLong = (build: Pick<MakeBuild, "long">) => FOLDS.parts + build.long + GOES / 2;

/**
 * Writes the place of a view of the drawing into one that stands at rest, column after column as three.js keeps it, with the walls stood up by `walls`, 0 to 1. At 0 all
 * lie on the floor as on the sheet. At 1 the front view stands behind the machine and the side view at its right, each part's outline right
 * behind and beside the part: that is how the three views of a drawing belong together.
 */
export function standView({ views, ground }: Pick<MakeSheet, "views" | "ground">, view: MakeSheetView, walls: number, into: { [at: number]: number }): void {
  const front = views.find(({ id }) => id === "front") ?? view;
  const angle = (walls * Math.PI) / 2;
  const [c, s] = [Math.cos(angle), Math.sin(angle)];
  // The line the front view turns about: where it stands on the floor.
  const hinge = front.by[1] + ground;
  let [ux, uy, uz, vy, vz] = [1, 0, 0, 1, 0];
  let [x, y, z] = [view.by[0], view.by[1], ground];
  if (view.id !== "top") {
    [vy, vz] = [c, s];
    y = hinge - ground * c;
    z = ground - ground * s;
  }
  if (view.id === "side") {
    // The side view turns about the corner of the two walls, which stands so that each of its lines is beside what it shows.
    const corner = Math.max(view.by[0] - hinge, front.by[0] + front.to[0]);
    const out = view.by[0] - corner;
    [ux, uy, uz] = [c, -s * s, s * c];
    x = corner + out * c;
    y -= out * s * s;
    z += out * s * c;
  }
  into[0] = ux;
  into[1] = uy;
  into[2] = uz;
  into[5] = vy;
  into[6] = vz;
  into[12] = x;
  into[13] = y;
  into[14] = z;
}
