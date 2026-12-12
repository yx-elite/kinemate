import path from "node:path";
import { fileURLToPath } from "node:url";

// For tests of runs, here and in the helper (`@kinemate/ai/testing`): the stand-in Claude Code, the
// Python that runs the real tool box, and a machine small enough to write out by hand.

/** The stand-in Claude Code. With FAKE_CLAUDE_SCRIPT set, it plays a run against the real tool box. */
export const FAKE_CLAUDE = fileURLToPath(new URL("../test/fake-claude.mjs", import.meta.url));
export const REPO = fileURLToPath(new URL("../../..", import.meta.url));
/** The worker's Python, which also runs the tool box, as in the app. */
export const PYTHON = path.join(REPO, ".venv", ...(process.platform === "win32" ? ["Scripts", "python.exe"] : ["bin", "python"]));

/** A machine of two parts: a rod on the centre line of its body. */
export const ROD = "Unit/Rod:1";

/** The tree.json and parts.json of the two-part machine, as far as the tool box reads them. */
export function twoPartMachine() {
  const node = (name: string, kind: string, parent: string | null) => ({ path: parent ? `${parent}/${name}` : name, name, parent, design: `#${name}`, kind });
  const shape = (name: string, radius: number, length: number) => ({
    name,
    volume: Math.PI * radius ** 2 * length,
    area: 1,
    moments: [1, 2, 2],
    box: [[-radius, 0, -radius], [radius, length, radius]],
    fastener: null,
  });
  const at = (y: number) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, y, 0, 1];
  return {
    tree: { nodes: [node("Unit", "assembly", null), node("Rod:1", "part", "Unit"), node("Body:1", "part", "Unit")] },
    parts: {
      shapes: { rod: shape("Rod", 8, 80), body: shape("Body", 22, 100) },
      parts: [
        { path: ROD, shape: "rod", transform: at(50), box: [[-8, 50, -8], [8, 130, 8]], center: [0, 90, 0] },
        { path: "Unit/Body:1", shape: "body", transform: at(0), box: [[-22, 0, -22], [22, 100, 22]], center: [0, 50, 0] },
      ],
      skipped: [],
    },
  };
}

/** A right proposal for the two-part machine: the rod is a stopper that rises 25 mm. */
export const TWO_PART_PROPOSAL = {
  belts: [],
  groups: [{ id: "stop1", name: "Stopper", kind: "slide", parts: [ROD], axis: [0, 1, 0], travel: 25, modelledAt: 0, evidence: "A rod in its body", sure: "high" }],
  stations: [],
  cycle: [{ id: "s1", do: "move", group: "stop1", to: 25, start: { first: true }, time: 0.3, why: "Stops the pallet" }],
};
