import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { type CyclesFile, cycleOf, forCycle, motionStamp } from "@kinemate/schema";
import { createWorkspace, listVersions, modulePaths, publishCache, readLook, readRevision, releaseLock, saveProposal, saveVersion, takeLock } from "@kinemate/workspace";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { partsFile } from "../../../../packages/workspace/src/test-helpers";
import { addFullModule } from "../../../../packages/workspace/test/full-module";
import { cyclesIn, saveThreeCycles } from "../../../../packages/workspace/test/three-cycles";
import { helperRuns } from "./ai-runs";
import { helperBuilders } from "./builders";
import { helperJobs } from "./jobs";
import { changeIn, named, type Way, WAYS } from "./module-ways";
import { tempHome } from "./temp-home";

// A module with three cycles, and every route of the helper that can change a module. Whatever a route does to one cycle,
// the other two are the same to the byte, in the module or in the version saved right before it.

vi.mock("./show-in-folder", () => ({ showInFolder: async () => {} }));

const home = tempHome();
/** These start the AI program. What a run changes is in `rewind.test.ts`. */
const STARTS_AI = ["ai/runs", "revisions/[revision]/update/ask"];
const ways = WAYS.filter(({ route, method }) => method !== "POST" || !STARTS_AI.includes(route));

let workspace: { id: string; path: string };
let three: CyclesFile;
let was: Record<string, string>;
const files = () => modulePaths(workspace.path, "infeed");

beforeEach(async () => {
  vi.spyOn(helperJobs(), "start").mockResolvedValue(undefined);
  workspace = await createWorkspace(home(), "Line");
  await addFullModule(workspace.path, "Infeed");
  three = await saveThreeCycles(files().motion);
  was = await cyclesIn(files().motion);
  // v001 is from before there were several cycles, and rev02 is ready for an update.
  const held = await takeLock(workspace.path, "infeed");
  await saveVersion(held, "Three cycles");
  // p001 is for the first cycle, and p002 finds the same for the third.
  await saveProposal(held, { ...JSON.parse(await readFile(files().proposal("p001").file, "utf8")), ...forCycle("c3") });
  const { sha256 } = (await readRevision(workspace.path, "infeed", "rev02"))!;
  await publishCache(held, "rev02", "parts", partsFile(sha256, 3));
  await releaseLock(held);
});

// The lock's beats are written in the background, and must end before the folder goes.
afterEach(() => helperBuilders().releaseAll());

/** The cycle a way changes: the main one when it names none. */
const about = (way: Way) => (way.send as { cycle?: string } | undefined)?.cycle ?? "c1";
/** Does one change as the page of that cycle does: made on it as it stands. */
const change = (way: Way) => changeIn(workspace.id, { ...way, ...(way.send && "on" in way.send && { send: { ...way.send, on: motionStamp(cycleOf(three, about(way))!) } }) });
/** The ways that must work here, so the test is about what they do and not about how they are refused. */
const works = (way: Way) => ["motion", "cycles", "look", "placement", "revisions", "revisions/[revision]/update", "versions", "versions/[version]", "versions/[version]/restore", ""].includes(way.route);

describe("a module with three cycles", () => {
  it.each(ways.map(named))("keeps the cycles a change is not about: %s", async (_, way) => {
    expect(await changeIn(workspace.id, { route: "lock", method: "POST", send: { action: "take" } })).toMatchObject({ status: 200 });
    const answer = await change(way);
    if (works(way)) expect(answer).toMatchObject({ status: 200 });
    const [folder] = await readdir(path.join(workspace.path, "modules"));
    if (way.route === "" && way.method === "DELETE") return expect(folder).toBeUndefined();

    const { motion } = modulePaths(workspace.path, folder!);
    const now = await cyclesIn(motion);
    if (way.route === "versions/[version]/restore") {
      // That version has one cycle. All three are in the one saved right before.
      expect(now).toEqual({});
      const [newest] = await listVersions(workspace.path, "infeed");
      expect(await cyclesIn(files().version(newest!.id).motion)).toEqual(was);
    } else if (way.route === "cycles") expect(now).toMatchObject({ c2: was.c2, c3: was.c3 });
    else expect({ ...now, ...(way.route === "motion" && { [about(way)]: was[about(way)] }) }).toEqual(was);
  });

  it("keeps a tour sent right behind its new cycle, before that one is saved", async () => {
    await changeIn(workspace.id, { route: "lock", method: "POST", send: { action: "take" } });
    const builders = helperBuilders();
    const add = builders.changeCycleList;
    let tours: ReturnType<typeof changeIn> | undefined;
    vi.spyOn(builders, "changeCycleList").mockImplementationOnce((...asked) => {
      const added = add(...asked);
      // The new cycle waits for its turn, and is not in the file yet.
      tours = changeIn(workspace.id, { route: "look", method: "POST", send: { tours: [{ id: "film", cycle: "c4", name: "Film" }, { id: "lost", cycle: "c9" }] } });
      return added;
    });
    expect(await changeIn(workspace.id, { route: "cycles", method: "POST", send: { changes: [{ change: "add", cycle: { id: "c4", steps: [] }, at: 3 }] } })).toMatchObject({ status: 200 });
    expect(await tours).toMatchObject({ status: 200 });
    expect((await readLook(workspace.path, "infeed")).tours).toEqual([{ id: "film", name: "Film", cycle: "c4" }]);
  });

  it("keeps the cycle Kinora works on until she is done", async () => {
    const remove = (id: string) => changeIn(workspace.id, { route: "cycles", method: "POST", send: { changes: [{ change: "remove", id }] } });
    await changeIn(workspace.id, { route: "lock", method: "POST", send: { action: "take" } });
    vi.spyOn(helperRuns(), "cycleWorkedOn").mockReturnValueOnce("c2").mockReturnValueOnce("c2");
    vi.spyOn(helperRuns(), "running").mockReturnValueOnce("Infeed");
    expect(await remove("c2")).toMatchObject({ code: "AI_RUN_BUSY" });
    expect(await cyclesIn(files().motion)).toEqual(was);
    expect(await remove("c3")).toMatchObject({ status: 200 });
    expect(await cyclesIn(files().motion)).toEqual({ c1: was.c1, c2: was.c2 });
  });
});
