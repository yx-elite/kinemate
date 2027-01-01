import { randomUUID } from "node:crypto";
import { writeFileSync } from "node:fs";
import { chmod, cp, mkdir, mkdtemp, readdir, rename, rm, symlink, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { Readable } from "node:stream";
import { setTimeout as sleep } from "node:timers/promises";
import { motionStamp, type Person } from "@kinemate/schema";
import { addModule, createWorkspace, currentPerson, currentRevision, DeleteUnfinishedError, ImportCancelledError, listHistory, listRevisions, listVersions, loadSettings, LockHeldError, openWorkspace, readLook, readPlacement, saveSettings, settingsPath, switchMark, takeLock } from "@kinemate/workspace";
import { asIs } from "@kinemate/words";
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { type Builders, createBuilders, NotBuildingError } from "./builders";
import { createJobs } from "./jobs";
import { moduleOf, type ModuleRef } from "./module-ref";

const TWO_MINUTES = 120_000;
// Beats every 5 ms, so a pause of 30 ms holds a few beats.
const FAST_BEATS = { beatEvery: 5, staleAfter: TWO_MINUTES };
const nextBeats = () => sleep(30);
/** The id of the workspace at `root`, as the list of workspaces on this computer has it. */
const WORKSPACE = "3f0d1f9e-5a53-4a0c-9d1e-6f6a5f0b7c21";

let root: string;
let infeed: ModuleRef;
let helpers: Builders[];
/** What the helpers asked of the job queue, instead of running real jobs. "by itself" when no person asked. */
let asked: string[];
/** Whether a job runs on this computer. */
let working = false;
/** Cancelling a job waits for this, so a test can hold up the module's queue. */
let cancelling: Promise<void>;
const jobs = {
  start: async (held: { moduleId: string }, revision: string, kind: string, options?: { byItself?: boolean }) =>
    void asked.push(`${kind} ${held.moduleId} ${revision}${options?.byItself ? " by itself" : ""}`),
  cancel: () => cancelling,
  cancelModule: async (module: ModuleRef) => void asked.push(`cancel ${module.moduleId}`),
  forgetModule: async () => {},
  busy: () => working,
};

beforeEach(async () => {
  root = await mkdtemp(path.join(os.tmpdir(), "km-builders-"));
  const folders = ["infeed", "gripper"].flatMap((id) => ["source", "versions"].map((folder) => path.join(root, "modules", id, folder)));
  await Promise.all(folders.map((folder) => mkdir(folder, { recursive: true })));
  infeed = { root, moduleId: "infeed" };
  helpers = [];
  asked = [];
  working = false;
  cancelling = Promise.resolve();
  // Imports keep a local copy. Inside `root`, so it goes with it after the test.
  process.env.KINEMATE_HOME = path.join(root, "home");
});

afterEach(async () => {
  await Promise.all(helpers.map((helper) => helper.releaseAll()));
  await rm(root, { recursive: true, force: true });
});

/**
 * One helper process: one person on one computer. Two of them in one test act as two people on one
 * workspace. Locks taken with `takeLock` directly name `currentPerson()`, someone else again.
 */
function startHelper({ clock, beatEvery = FAST_BEATS.beatEvery, you, runs }: { clock?: () => number; beatEvery?: number; you?: Person; runs?: NonNullable<Parameters<typeof createBuilders>[0]>["runs"] } = {}) {
  const person = you ?? { user: `Engineer ${helpers.length + 1}`, computer: `Computer ${helpers.length + 1}` };
  const helper = createBuilders({ clock, timing: { ...FAST_BEATS, beatEvery }, you: person, jobs, ...(runs && { runs }) });
  helpers.push(helper);
  return helper;
}

/** A clock that only moves when the test says so. */
function fakeClock() {
  let now = Date.now();
  return { clock: () => now, wait: (ms: number) => (now += ms) };
}

describe("windows of one helper", () => {
  it("lets one window build, and tells the others you build in another window", async () => {
    const helper = startHelper();
    const mine = await helper.act(infeed, "window-a", "take");
    expect(mine.kind).toBe("mine");

    const other = await helper.state(infeed, "window-b");
    expect(other).toEqual({ kind: "mine-other-window", lock: mine.kind === "mine" && mine.lock });
    expect((await helper.state(infeed, "window-a")).kind).toBe("mine");
  });

  it("moves building to another window of yours without a new lock", async () => {
    const helper = startHelper();
    const first = await helper.act(infeed, "window-a", "take");
    const moved = await helper.act(infeed, "window-b", "take");

    expect(moved).toEqual({ kind: "mine", lock: first.kind === "mine" && first.lock });
    expect((await helper.state(infeed, "window-a")).kind).toBe("mine-other-window");
  });

  it("never lets a window that isn't building stop building", async () => {
    const helper = startHelper();
    await helper.act(infeed, "window-a", "take");

    expect((await helper.act(infeed, "window-b", "stop")).kind).toBe("mine-other-window");
    expect((await helper.state(infeed, "window-a")).kind).toBe("mine");
  });
});

describe("a change to the helper's code", () => {
  it("keeps the lock: a registry made by the newer code goes on building in the same window", async () => {
    // While `pnpm dev` runs, every change loads this file again and makes a new registry. Only the
    // locks are kept from one to the next.
    const entries = new Map();
    const person = { user: "Engineer 1", computer: "Computer 1" };
    const before = createBuilders({ timing: FAST_BEATS, you: person, jobs, entries });
    const after = createBuilders({ timing: FAST_BEATS, you: person, jobs, entries });
    helpers.push(after);
    const building = await before.act(infeed, "window-a", "take");

    expect(await after.state(infeed, "window-a")).toEqual(building);
    expect((await after.state(infeed, "window-b")).kind).toBe("mine-other-window");
    await after.savePlacement(infeed, "window-a", { format: 1, up: "y" });
    expect((await after.act(infeed, "window-a", "stop")).kind).toBe("free");
  });
});

describe("two computers", () => {
  it("refuses the second computer while the first builds, and lets it build after a stop", async () => {
    const first = startHelper();
    const second = startHelper();
    const building = await first.act(infeed, "window-a", "take");

    expect((await second.state(infeed, "window-b")).kind).toMatch(/^theirs-/);
    const refused = await second.act(infeed, "window-b", "take").catch((error: unknown) => error);
    expect(refused).toBeInstanceOf(LockHeldError);
    expect((refused as LockHeldError).lock).toEqual(building.kind === "mine" && building.lock);

    expect((await first.act(infeed, "window-a", "stop")).kind).toBe("free");
    expect((await second.act(infeed, "window-b", "take")).kind).toBe("mine");
  });

  it("takes over only after the builder's heartbeat stood still for two minutes, and only when asked", async () => {
    // A builder whose helper crashed: it holds the lock, and nothing beats.
    const crashed = await takeLock(root, "infeed");
    const time = fakeClock();
    const helper = startHelper({ clock: time.clock });

    expect((await helper.state(infeed, "window-b")).kind).toBe("theirs-alive");
    time.wait(TWO_MINUTES - 1);
    await expect(helper.act(infeed, "window-b", "take-over")).rejects.toBeInstanceOf(LockHeldError);

    time.wait(1);
    expect((await helper.state(infeed, "window-b")).kind).toBe("theirs-stale");
    await expect(helper.act(infeed, "window-b", "take")).rejects.toBeInstanceOf(LockHeldError);
    const taken = await helper.act(infeed, "window-b", "take-over");
    expect(taken).toMatchObject({ kind: "mine", lock: { takenOverFrom: crashed.lock.builder } });
    expect((await listHistory(root, "infeed")).events).toEqual([expect.objectContaining({ kind: "take-over", by: taken.kind === "mine" && taken.lock.builder, from: crashed.lock.builder })]);
  });

  it("stops counting itself the builder once someone took over, and can't free their lock", async () => {
    // This helper beats once and then stays quiet, like a computer that went to sleep.
    const sleepy = startHelper({ beatEvery: 3_600_000 });
    await sleepy.act(infeed, "window-a", "take");
    await nextBeats();
    const time = fakeClock();
    const other = startHelper({ clock: time.clock });
    await other.state(infeed, "window-b");
    time.wait(TWO_MINUTES);
    expect((await other.act(infeed, "window-b", "take-over")).kind).toBe("mine");

    expect((await sleepy.state(infeed, "window-a")).kind).toMatch(/^theirs-/);
    await expect(sleepy.act(infeed, "window-a", "take")).rejects.toBeInstanceOf(LockHeldError);
    await sleepy.act(infeed, "window-a", "stop");
    expect((await other.state(infeed, "window-b")).kind).toBe("mine");
  });

  it("stops building when a dead taker's claim blocks the release, and lets the next taker in once it stood still", async () => {
    const first = startHelper();
    const building = await first.act(infeed, "window-a", "take");
    if (building.kind !== "mine") throw new Error(`expected to build, got ${building.kind}`);
    // A taker on another computer claimed this lock and died before it ended it.
    await writeFile(path.join(root, "modules", "infeed", "lock-beats", `${building.lock.token}.ending.0`), "");

    expect((await first.act(infeed, "window-a", "stop")).kind).toBe("theirs-alive");
    const time = fakeClock();
    const second = startHelper({ clock: time.clock });
    expect((await second.state(infeed, "window-b")).kind).toBe("theirs-alive");
    time.wait(TWO_MINUTES);
    expect((await second.act(infeed, "window-b", "take-over")).kind).toBe("mine");
  });

  it("shows an empty lock.json as someone unknown building, and takes it over after two minutes", async () => {
    // A helper crashed after making lock.json, before filling it in.
    await writeFile(path.join(root, "modules", "infeed", "lock.json"), "");
    const time = fakeClock();
    const helper = startHelper({ clock: time.clock });

    expect(await helper.state(infeed, "window-b")).toEqual({ kind: "unknown-checking", lock: { token: "broken" }, staleAt: time.clock() + TWO_MINUTES });
    await expect(helper.act(infeed, "window-b", "take")).rejects.toBeInstanceOf(LockHeldError);
    time.wait(TWO_MINUTES);
    expect((await helper.state(infeed, "window-b")).kind).toBe("unknown-stale");
    expect(await helper.act(infeed, "window-b", "take-over")).toMatchObject({ kind: "mine", lock: { takenOverFrom: null } });
  });

  it("lets you resume building within seconds after your helper crashed, while the other computer still counts down", async () => {
    // Your helper crashed while building, and you start it again: a new helper, as you.
    const crashed = await takeLock(root, "infeed");
    const time = fakeClock();
    const other = startHelper({ clock: time.clock });
    expect((await other.state(infeed, "window-b")).kind).toBe("theirs-alive");
    const restartedTime = fakeClock();
    const restarted = startHelper({ clock: restartedTime.clock, you: currentPerson() });

    // It waits one beat, in case another Kinemate of yours still builds.
    expect((await restarted.state(infeed, "window-a")).kind).toBe("mine-checking");
    await expect(restarted.act(infeed, "window-a", "take")).rejects.toBeInstanceOf(LockHeldError);
    restartedTime.wait(20_000);
    expect((await restarted.state(infeed, "window-a")).kind).toBe("mine-stopped");
    const resumed = await restarted.act(infeed, "window-a", "take");
    expect(resumed).toMatchObject({ kind: "mine", lock: { builder: crashed.lock.builder, takenOverFrom: crashed.lock.builder } });

    // The other computer's countdown would have ended now. It sees the new, live lock instead.
    await nextBeats();
    time.wait(TWO_MINUTES);
    expect((await other.state(infeed, "window-b")).kind).toBe("theirs-alive");
    await expect(other.act(infeed, "window-b", "take-over")).rejects.toBeInstanceOf(LockHeldError);
  });

  it("frees every module it builds when the helper quits, before it answers a screen that asks meanwhile", async () => {
    const quitting = startHelper();
    const gripper = { root, moduleId: "gripper" };
    await quitting.act(infeed, "window-a", "take");
    await quitting.act(gripper, "window-a", "take");
    const quit = quitting.releaseAll();
    expect((await quitting.state(infeed, "window-a")).kind).toBe("free");
    await quit;

    const other = startHelper();
    expect((await other.act(infeed, "window-b", "take")).kind).toBe("mine");
    expect((await other.act(gripper, "window-b", "take")).kind).toBe("mine");
  });
});

describe("a network drive that drops while you build", () => {
  /** You build the Infeed over `drive`, a link as a drive letter is one. Teammates still reach the workspace at `root`. */
  async function buildOverDrive() {
    const drive = path.join(root, "Z");
    await symlink(root, drive, "junction");
    const runs = { running: () => undefined, stopModule: (module: ModuleRef) => void asked.push(`stop the run of ${module.moduleId}`), forgetModule: async () => {} };
    const helper = createBuilders({ timing: FAST_BEATS, you: { user: "Ada", computer: "Computer A" }, jobs, runs });
    helpers.push(helper);
    const line = { root: drive, moduleId: "infeed" };
    await helper.act(line, "window-a", "take");
    return { helper, line, drop: () => rename(drive, `${drive}-away`), comeBack: () => rename(`${drive}-away`, drive) };
  }

  it("keeps you building, with your jobs and Kinora's run, once the drive is back", async () => {
    const { helper, line, drop, comeBack } = await buildOverDrive();
    await drop();
    // The page asks every 3 s, and keeps what it shows when the answer is an error.
    await expect(helper.state(line, "window-a")).rejects.toMatchObject({ code: "WORKSPACE_AWAY" });
    await expect(helper.savePlacement(line, "window-a", { format: 1, up: "y" })).rejects.toMatchObject({ code: "WORKSPACE_AWAY" });
    // The lock can't be freed now, so Stop building says so and changes nothing.
    await expect(helper.act(line, "window-a", "stop")).rejects.toMatchObject({ code: "WORKSPACE_AWAY" });
    await comeBack();

    expect((await helper.state(line, "window-a")).kind).toBe("mine");
    await helper.savePlacement(line, "window-a", { format: 1, up: "y" });
    expect(asked).toEqual([]);
  });

  it("still lets the window that builds stop a job and Kinora's run while the drive is away, and no other window", async () => {
    const { helper, line, drop, comeBack } = await buildOverDrive();
    await drop();
    const stopRun = (window: string) => helper.asBuilderEvenAway(line, window, () => "stopped");
    await expect(stopRun("window-a")).resolves.toBe("stopped");
    await expect(stopRun("window-b")).rejects.toBeInstanceOf(NotBuildingError);
    await expect(helper.cancelJob(line, "window-a", "some job")).resolves.toBeUndefined();
    await expect(helper.cancelJob(line, "window-b", "some job")).rejects.toBeInstanceOf(NotBuildingError);
    await comeBack();
  });

  it("ends your turn once the drive is back when a teammate took over meanwhile", async () => {
    const { helper, line, drop, comeBack } = await buildOverDrive();
    await drop();
    await nextBeats();
    const time = fakeClock();
    const teammate = startHelper({ clock: time.clock });
    await teammate.state(infeed, "window-b");
    time.wait(TWO_MINUTES);
    expect((await teammate.act(infeed, "window-b", "take-over")).kind).toBe("mine");
    await comeBack();

    await expect(helper.savePlacement(line, "window-a", { format: 1, up: "y" })).rejects.toBeInstanceOf(NotBuildingError);
    expect((await helper.state(line, "window-a")).kind).toMatch(/^theirs-/);
    expect(asked).toEqual(["stop the run of infeed", "cancel infeed"]);
  });

  it("ends your turn when someone deleted the module", async () => {
    const { helper, line } = await buildOverDrive();
    // On Windows a beat can hold a file open for a moment.
    await rm(path.join(root, "modules", "infeed"), { recursive: true, maxRetries: 5 });

    expect((await helper.state(line, "window-a")).kind).toBe("free");
    expect(asked).toEqual(["stop the run of infeed", "cancel infeed"]);
  });
});

describe("a file of a newer Kinemate that lands while you build, as a sync program brings one", () => {
  const newerMotion = () => writeFileSync(path.join(root, "modules", "infeed", "motion.json"), JSON.stringify({ format: 3 }));
  const files = async () => (await readdir(path.join(root, "modules", "infeed"), { recursive: true })).filter((name) => !name.startsWith("history")).sort();

  it("stops building at once when it lands in the middle of a save, says so in plain words, and saves nothing", async () => {
    const stopped = vi.fn();
    const helper = startHelper({ runs: { running: () => undefined, stopModule: stopped, forgetModule: async () => {} } });
    await helper.act(infeed, "window-a", "take");
    asked = [];

    const save = helper.changeLook(infeed, "window-a", (look) => {
      newerMotion();
      return { ...look, light: { preset: "studio" } } as typeof look;
    });
    await expect(save).rejects.toMatchObject({ code: "NEWER_MODULE", message: "Your change was not saved. A newer Kinemate saved this module. Update Kinemate to change it." });
    expect(await files()).toEqual(["lock-beats", "motion.json", "source", "versions"]);
    expect(asked).toEqual(["cancel infeed"]);
    expect(stopped).toHaveBeenCalledTimes(1);
    expect(await helper.state(infeed, "window-a")).toEqual({ kind: "newer", hidden: ["motion"] });
    // A stop would be one more line in the module.
    expect((await listHistory(root, "infeed")).events.map(({ kind }) => kind)).toEqual(["build"]);
  });

  it("lets the lock go also when no window asks any more", async () => {
    const helper = startHelper();
    await helper.act(infeed, "window-a", "take");
    newerMotion();
    await expect.poll(files).toEqual(["lock-beats", "motion.json", "source", "versions"]);
    await expect(helper.act(infeed, "window-a", "take")).rejects.toMatchObject({ code: "NEWER_MODULE" });
  });
});

describe("another folder of the workspace you build in", () => {
  /** A window on a module's page. It knows the workspace only by its id, so each of its requests looks the folder up. */
  async function buildInWindow(parent = root, clock?: () => number) {
    const workspace = await createWorkspace(parent, "Line A");
    await addModule(workspace.path, "Infeed");
    const page = () => moduleOf({ id: workspace.id, module: "infeed" });
    const helper = startHelper({ clock });
    await helper.act(await page(), "window-a", "take");
    return { workspace, helper, page };
  }

  it("leaves your window in the first folder when you open a copy of it, and saves nothing into the copy", async () => {
    const { workspace, helper, page } = await buildInWindow();
    const backup = path.join(root, "backup", "Line A.kinemate");
    // The beats go on meanwhile: one may be gone again before it is copied.
    await cp(workspace.path, backup, { recursive: true, filter: (from) => !from.includes("lock-beats") });
    await openWorkspace(backup);

    expect((await helper.state(await page(), "window-a")).kind).toBe("mine");
    await helper.savePlacement(await page(), "window-a", { format: 1, up: "y" });
    expect([await readPlacement(workspace.path, "infeed"), await readPlacement(backup, "infeed")]).toEqual([{ format: 1, up: "y" }, { format: 1 }]);
  });

  it("never locks you out by your own lock when you open the same folder by another path", async () => {
    const { helper, page } = await buildInWindow();
    const link = `${root}-link`;
    await symlink(root, link, "junction");
    try {
      const again = await openWorkspace(path.join(link, "Line A.kinemate"));
      expect((await helper.state(await page(), "window-a")).kind).toBe("mine");
      expect((await helper.act(await moduleOf({ id: again.id, module: "infeed" }), "window-b", "take")).kind).toBe("mine");
    } finally {
      await rm(link);
    }
  });

  it("never locks you out by your own lock when you opened the folder by another path while your drive was away", async () => {
    const drive = path.join(root, "Z");
    await symlink(root, drive, "junction");
    const { clock, wait } = fakeClock();
    const { helper, page } = await buildInWindow(drive, clock);
    await rename(drive, `${drive}-away`);
    await openWorkspace(path.join(root, "Line A.kinemate"));
    await rename(`${drive}-away`, drive);

    // Its window now asks by the other path, every 3 s. The first beat it sees ends the old one, however long the disk takes.
    const state = async () => (await helper.state(await page(), "window-a")).kind;
    await expect.poll(state).toBe("theirs-alive");
    // The old one's last beat may have come after that look. From here on it beats no more, so you can go on.
    await state();
    wait(2 * FAST_BEATS.beatEvery);
    expect(await state()).toBe("mine-stopped");
    expect((await helper.act(await page(), "window-a", "take")).kind).toBe("mine");
    expect((await helper.act(await page(), "window-a", "stop")).kind).toBe("free");
  });

  it("goes on building when the folder is on your list twice, and something looks at it by its other path", async () => {
    const { helper, page } = await buildInWindow();
    const link = path.join(root, "Z");
    await symlink(root, link, "junction");
    // As on a network drive that gives folders no number: nothing says that both are one folder.
    const settings = await loadSettings();
    const other = { ...settings.recentWorkspaces[0]!, id: randomUUID(), path: path.join(link, "Line A.kinemate") };
    await writeFile(settingsPath(), JSON.stringify({ ...settings, recentWorkspaces: [...settings.recentWorkspaces, other] }));

    // Home asks this for every workspace on your list.
    const byZ = { root: other.path, moduleId: "infeed" };
    await expect.poll(async () => (await helper.state(byZ, "window-b")).kind).toBe("theirs-alive");
    expect((await helper.state(await page(), "window-a")).kind).toBe("mine");
    expect(asked).toEqual([]);
  });
});

describe("importing a STEP file", () => {
  // A request that stays open.
  const open = new AbortController().signal;
  const step = (seed: string) => ({ name: `${seed}.stp`, body: Readable.from([Buffer.from(`ISO-10303-21;\nHEADER; /* ${seed} */\n`)]) });

  /**
   * An import that has begun, whose file comes only with `sends`: until then a test can hold up the module's
   * queue, which the end of the import waits for. `sends` is done once all of the file came.
   */
  const slowImport = (helper: Builders, seed: string) => {
    let send!: () => void;
    const sending = new Promise<void>((resolve) => (send = resolve));
    async function* body() {
      await sending;
      yield* step(seed).body;
    }
    const localCopies = () => readdir(path.join(root, "home", "cache", "steps")).then(({ length }) => length, () => 0);
    return {
      imported: helper.importStep(infeed, "window-a", { ...step(seed), body: body() }, open),
      sends: async () => {
        send();
        // The local copy is moved into place once the whole file is there.
        await expect.poll(localCopies).toBeGreaterThan(0);
        await sleep(200);
      },
    };
  };

  it("imports only for the window that builds", async () => {
    const helper = startHelper();
    await expect(helper.importStep(infeed, "window-a", step("a"), open)).rejects.toBeInstanceOf(NotBuildingError);
    await helper.act(infeed, "window-a", "take");
    await expect(helper.importStep(infeed, "window-b", step("a"), open)).rejects.toBeInstanceOf(NotBuildingError);
    await expect(helper.importStep(infeed, "window-a", step("a"), open)).resolves.toMatchObject({ kind: "imported", revision: { id: "rev01" } });
    expect((await listRevisions(root, "infeed")).map((revision) => revision.id)).toEqual(["rev01"]);
  });

  it("leaves the module on its file when it got a motion while the newer file was on its way", async () => {
    const helper = startHelper();
    await helper.act(infeed, "window-a", "take");
    await helper.importStep(infeed, "window-a", step("a"), open);
    const { imported, sends } = slowImport(helper, "b");
    await helper.changeMotion(infeed, "window-a", [{ change: "target", target: 4 }], { madeOn: motionStamp(null) });
    await sends();
    expect((await imported).revision).toMatchObject({ id: "rev02", waits: true });
    expect(await currentRevision(root, "infeed")).toBe("rev01");
  });

  it("asks for the parts tree and then the processing once the file is saved, and stops the module's jobs when you stop building", async () => {
    const helper = startHelper();
    await helper.act(infeed, "window-a", "take");
    await helper.importStep(infeed, "window-a", step("a"), open);
    expect(asked).toEqual(["scan infeed rev01 by itself", "process infeed rev01 by itself"]);
    await helper.act(infeed, "window-a", "stop");
    expect(asked).toEqual(["scan infeed rev01 by itself", "process infeed rev01 by itself", "cancel infeed"]);
  });

  it("processes the newest revision when you start building, so a deleted or crashed cache comes back by itself", async () => {
    const helper = startHelper();
    await helper.act(infeed, "window-a", "take");
    await helper.importStep(infeed, "window-a", step("a"), open);
    await helper.importStep(infeed, "window-a", step("b"), open);
    await helper.act(infeed, "window-a", "stop");
    asked = [];
    await helper.act(infeed, "window-a", "take");
    expect(asked).toEqual(["scan infeed rev02 by itself", "process infeed rev02 by itself"]);
  });

  it("processes only for the window that builds, before any worker starts", async () => {
    const helper = startHelper();
    await expect(helper.startJob(infeed, "window-a", "rev01", "process")).rejects.toBeInstanceOf(NotBuildingError);
    await helper.act(infeed, "window-a", "take");
    await expect(helper.startJob(infeed, "window-b", "rev01", "process")).rejects.toBeInstanceOf(NotBuildingError);
    expect(asked).toEqual([]);
  });

  it("stops the old builder's jobs when someone takes over, and lets the new builder process", async () => {
    // The first builder's heartbeat stands still, as on a computer that went to sleep.
    const first = startHelper({ beatEvery: TWO_MINUTES * 10 });
    await first.act(infeed, "window-a", "take");
    await nextBeats();
    const time = fakeClock();
    const second = startHelper({ clock: time.clock });
    await second.state(infeed, "window-b");
    time.wait(TWO_MINUTES);
    expect((await second.act(infeed, "window-b", "take-over")).kind).toBe("mine");

    expect((await first.state(infeed, "window-a")).kind).not.toBe("mine");
    await second.startJob(infeed, "window-b", "rev01", "process");
    expect(asked).toEqual(["cancel infeed", "process infeed rev01"]);
  });

  it("puts the module back on a file it has in the module's queue, never in the middle of a restore or another change", async () => {
    const helper = startHelper();
    await helper.act(infeed, "window-a", "take");
    for (const seed of ["a", "b"]) await helper.importStep(infeed, "window-a", step(seed), open);
    const { imported, sends } = slowImport(helper, "a");
    let changed!: () => void;
    const change = helper.asBuilder(infeed, "window-a", () => new Promise<void>((resolve) => (changed = resolve)));
    await sends();
    expect(await currentRevision(root, "infeed")).toBe("rev02");
    changed();
    await Promise.all([change, imported]);
    expect(await currentRevision(root, "infeed")).toBe("rev01");
  });

  it("starts no job when you stopped building while the file was saved", async () => {
    const helper = startHelper();
    await helper.act(infeed, "window-a", "take");
    const { imported, sends } = slowImport(helper, "a");
    // A cancel holds up the module's queue. The end of the import waits behind it, and the stop behind that.
    let cancelled!: () => void;
    cancelling = new Promise((resolve) => (cancelled = resolve));
    const cancel = helper.cancelJob(infeed, "window-a", "some-job");
    await sends();
    const stopped = helper.act(infeed, "window-a", "stop");
    cancelled();

    await Promise.all([cancel, stopped, imported]);
    expect(await listRevisions(root, "infeed")).toHaveLength(1);
    expect(asked).toEqual(["cancel infeed"]);
  });

  it("cancels an upload still running when you stop building", async () => {
    const helper = startHelper();
    await helper.act(infeed, "window-a", "take");
    let stopped: Promise<unknown> | undefined;
    async function* slowUpload() {
      yield Buffer.from("ISO-10303-21;\nHEADER;\n");
      stopped = helper.act(infeed, "window-a", "stop");
      await stopped;
      yield Buffer.from("DATA;\n");
    }
    await expect(helper.importStep(infeed, "window-a", { name: "a.stp", body: slowUpload() }, open)).rejects.toBeInstanceOf(ImportCancelledError);
    expect(await listRevisions(root, "infeed")).toEqual([]);
  });

  it("deletes what a crashed import left when you start building", async () => {
    const source = path.join(root, "modules", "infeed", "source");
    await mkdir(path.join(source, ".importing-crashed"));
    await startHelper().act(infeed, "window-a", "take");
    expect(await readdir(source)).toEqual([]);
  });
});

/** A helper whose window-a builds the module and imported its first STEP file. */
async function startWithFile() {
  const helper = startHelper();
  await helper.act(infeed, "window-a", "take");
  await helper.importStep(infeed, "window-a", { name: "a.stp", body: Readable.from([Buffer.from("ISO-10303-21;\n")]) }, new AbortController().signal);
  return helper;
}

it("saves no look and no placement of a page that shows the module as it was before a restore", async () => {
  const helper = await startWithFile();
  await helper.saveVersion(infeed, "window-a");
  const on = await switchMark(root, "infeed");
  const saves = (madeOn: string) => [helper.changeLook(infeed, "window-a", (look) => ({ ...look, light: { scene: "lab" } }), madeOn), helper.savePlacement(infeed, "window-a", { format: 1, up: "y" }, madeOn)];
  await helper.restoreVersion(infeed, "window-a", "v001");
  for (const save of saves(on)) await expect(save).rejects.toMatchObject({ code: "MODULE_SWITCHED" });
  expect(await Promise.all([readLook(root, "infeed"), readPlacement(root, "infeed")])).toEqual([{ format: 1 }, { format: 1 }]);
  await Promise.all(saves(await switchMark(root, "infeed")));
  expect(await readPlacement(root, "infeed")).toEqual({ format: 1, up: "y" });
});

describe("saving and deleting a version", () => {
  it("saves and deletes only for the window that builds", async () => {
    const helper = await startWithFile();
    await expect(helper.saveVersion(infeed, "window-b")).rejects.toBeInstanceOf(NotBuildingError);
    await expect(helper.saveVersion(infeed, "window-a")).resolves.toMatchObject({ kind: "saved", version: { id: "v001", revision: "rev01" } });
    await expect(helper.deleteVersion(infeed, "window-b", "v001")).rejects.toBeInstanceOf(NotBuildingError);
    expect((await listVersions(root, "infeed")).map((version) => version.id)).toEqual(["v001"]);
    await helper.deleteVersion(infeed, "window-a", "v001");
    expect(await listVersions(root, "infeed")).toEqual([]);
  });

  it("restores and notes a version only for the window that builds, and processes the STEP file it brings back", async () => {
    const helper = startHelper();
    await helper.act(infeed, "window-a", "take");
    const importSeed = (seed: string) => helper.importStep(infeed, "window-a", { name: `${seed}.stp`, body: Readable.from([Buffer.from(`ISO-10303-21;\n/* ${seed} */\n`)]) }, new AbortController().signal);
    await importSeed("a");
    await helper.saveVersion(infeed, "window-a", "On a");
    await importSeed("b");
    await expect(helper.restoreVersion(infeed, "window-b", "v001")).rejects.toBeInstanceOf(NotBuildingError);
    await expect(helper.setVersionNote(infeed, "window-b", "v001", "No")).rejects.toBeInstanceOf(NotBuildingError);

    asked = [];
    await expect(helper.restoreVersion(infeed, "window-a", "v001")).resolves.toMatchObject({ before: { version: { id: "v002", revision: "rev02" } }, restored: { id: "v001", revision: "rev01" } });
    expect(await currentRevision(root, "infeed")).toBe("rev01");
    expect(asked).toEqual(["scan infeed rev01 by itself", "process infeed rev01 by itself"]);
    await expect(helper.setVersionNote(infeed, "window-a", "v001", "The first line")).resolves.toMatchObject({ id: "v001", note: "The first line" });
  });

  it("writes down who built and stopped in the module's history", async () => {
    const helper = startHelper({ you: { user: "Ada", computer: "Computer A" } });
    await helper.act(infeed, "window-a", "take");
    await helper.act(infeed, "window-b", "take");
    await helper.act(infeed, "window-b", "stop");
    const { events } = await listHistory(root, "infeed");
    expect(events.map((event) => [event.kind, event.by.user])).toEqual([
      ["stop", "Ada"],
      ["build", "Ada"],
    ]);
  });
});

describe("deleting a module or a workspace", () => {
  const modules = [
    { id: "infeed", name: "Infeed" },
    { id: "gripper", name: "Gripper" },
  ];
  const left = async () => (await readdir(path.join(root, "modules"))).sort();

  it("deletes a module from any window, after its jobs stopped", async () => {
    const helper = startHelper();
    await helper.act(infeed, "window-a", "take");

    await helper.deleteModule(infeed, WORKSPACE);

    expect(asked).toContain("cancel infeed");
    expect(await left()).toEqual(["gripper"]);
  });

  it("deletes a module nobody builds, and refuses one someone else builds", async () => {
    const mine = startHelper();
    const theirs = startHelper({ you: { user: "Engineer B", computer: "Computer B" } });
    await theirs.act({ root, moduleId: "gripper" }, "window-b", "take");

    await expect(mine.deleteModule({ root, moduleId: "gripper" }, WORKSPACE)).rejects.toBeInstanceOf(LockHeldError);
    await mine.deleteModule(infeed, WORKSPACE);

    expect(await left()).toEqual(["gripper"]);
  });

  it("renames a module from any window, frees a lock taken just for it, and refuses one someone else builds", async () => {
    const named = (moduleId: string, name: string) =>
      writeFile(path.join(root, "modules", moduleId, "module.json"), JSON.stringify({ format: 1, id: moduleId, name, kind: "module", createdAt: new Date().toISOString(), createdBy: currentPerson() }));
    await Promise.all([named("infeed", "Infeed"), named("gripper", "Gripper")]);
    const mine = startHelper();
    const theirs = startHelper({ you: { user: "Engineer B", computer: "Computer B" } });

    expect(await mine.renameModule(infeed, "Infeed", "Outfeed")).toBe("Outfeed");
    expect((await theirs.act(infeed, "window-b", "take")).kind).toBe("mine");
    await expect(mine.renameModule(infeed, "Outfeed", "Feeder")).rejects.toBeInstanceOf(LockHeldError);

    await mine.act({ root, moduleId: "gripper" }, "window-a", "take");
    expect(await mine.renameModule({ root, moduleId: "gripper" }, "Gripper", "Picker")).toBe("Picker");
    expect((await mine.state({ root, moduleId: "gripper" }, "window-a")).kind).toBe("mine");
  });

  // Windows ignores a folder's read-only mark, and root ignores it everywhere, so the rename can't be made to fail there.
  it.skipIf(process.platform === "win32" || process.getuid?.() === 0)("stops building when the module can't be deleted, so nobody waits for its lock", async () => {
    const mine = startHelper();
    const theirs = startHelper({ you: { user: "Engineer B", computer: "Computer B" } });
    await mine.act(infeed, "window-a", "take");
    // Its folder can't be renamed, as when another program holds one of its files open on Windows.
    await chmod(path.join(root, "modules"), 0o555);
    await expect(mine.deleteModule(infeed, WORKSPACE)).rejects.toThrow();
    await chmod(path.join(root, "modules"), 0o755);

    expect(await left()).toEqual(["gripper", "infeed"]);
    expect((await mine.state(infeed, "window-a")).kind).toBe("free");
    expect((await theirs.act(infeed, "window-b", "take")).kind).toBe("mine");
  });

  it("forgets why a STEP file failed once its module is deleted, so the first file of a new one in its folder is processed", async () => {
    // The jobs are asked for, but no real worker starts.
    vi.stubEnv("KINEMATE_WORKER", path.join(root, "no-worker"));
    onTestFinished(() => void vi.unstubAllEnvs());
    const queue = createJobs();
    const helper = createBuilders({ timing: FAST_BEATS, jobs: queue });
    helpers.push(helper);
    const cantRead = async () => ({ state: "failed" as const, code: "READ_FAILED" as const, said: asIs("Error loading STEP file."), log: [] });
    const old = (["scan", "process"] as const).map((kind) => queue.add(infeed, { kind, revision: "rev01", work: cantRead }));
    await expect.poll(async () => (await queue.list(infeed)).map((job) => job.state)).toEqual(["failed", "failed"]);

    await helper.deleteModule(infeed, WORKSPACE);
    expect(await queue.list(infeed)).toEqual([]);
    await Promise.all(["source", "versions"].map((folder) => mkdir(path.join(root, "modules", "infeed", folder), { recursive: true })));
    await helper.act(infeed, "window-a", "take");
    await helper.importStep(infeed, "window-a", { name: "good.step", body: Readable.from([Buffer.from("ISO-10303-21;\nHEADER;\nENDSEC;\n")]) }, new AbortController().signal);
    const started = await queue.list(infeed);
    expect(started.map(({ kind, revision }) => `${kind} ${revision}`)).toEqual(["scan rev01", "process rev01"]);
    expect(started.filter(({ id }) => old.includes(id))).toEqual([]);
  });

  // Windows ignores a folder's read-only mark, and root ignores it everywhere, so the delete can't be made to fail there.
  it.skipIf(process.platform === "win32" || process.getuid?.() === 0)("takes the module's pin and its place among those you opened off, also when some of its files couldn't be deleted yet", async () => {
    const line = await createWorkspace(root, "Line A");
    for (const name of ["Infeed", "Gripper"]) {
      const { id } = await addModule(line.path, name);
      await openWorkspace(line.path, id);
      await saveSettings({ pin: { id: `${line.id}/${id}`, on: true } });
    }
    const source = path.join(line.path, "modules", "infeed", "source");
    await writeFile(path.join(source, "held-open.step"), "x");
    // The file can't be deleted, as while another program holds it open on Windows.
    await chmod(source, 0o500);
    await expect(startHelper().deleteModule({ root: line.path, moduleId: "infeed" }, line.id)).rejects.toBeInstanceOf(DeleteUnfinishedError);
    const hidden = (await readdir(path.join(line.path, "modules"))).find((name) => name.startsWith(".deleting-"))!;
    await chmod(path.join(line.path, "modules", hidden, "source"), 0o700);

    const { recentModules, pinned } = await loadSettings();
    expect({ opened: recentModules.map(({ moduleId }) => moduleId), pinned }).toEqual({ opened: ["gripper"], pinned: [`${line.id}/gripper`] });
  });

  it("refuses to clear a workspace while someone else builds one of its modules, and changes nothing", async () => {
    const mine = startHelper();
    const theirs = startHelper({ you: { user: "Engineer B", computer: "Computer B" } });
    await mine.act(infeed, "window-a", "take");
    await theirs.act({ root, moduleId: "gripper" }, "window-b", "take");

    await expect(mine.clearWorkspace(root, modules)).rejects.toThrow("Engineer B on Computer B is building Gripper");
    expect((await mine.state(infeed, "window-a")).kind).toBe("mine");
  });

  it("stops building the workspace's modules here before it goes", async () => {
    const helper = startHelper();
    await helper.act(infeed, "window-a", "take");

    await helper.clearWorkspace(root, modules);

    expect((await helper.state(infeed, "window-a")).kind).toBe("free");
    expect(asked).toContain("cancel infeed");
  });

  it("refuses when asked again after a teammate started building in the meantime", async () => {
    const mine = startHelper();
    const theirs = startHelper({ you: { user: "Engineer B", computer: "Computer B" } });
    await mine.clearWorkspace(root, modules);
    await theirs.act(infeed, "window-b", "take");

    await expect(mine.nobodyElseBuilds(root, modules)).rejects.toThrow("Engineer B on Computer B is building");
  });
});

describe("moveWorkspace", () => {
  const modules = [{ id: "infeed", name: "Infeed" }, { id: "gripper", name: "Gripper" }];
  let moved: string;
  let move: () => Promise<void>;
  beforeEach(() => {
    moved = `${root}-moved`;
    move = () => rename(root, moved);
  });
  // The helpers stop first: one that still builds writes its heartbeat into the folder while it goes.
  afterEach(async () => {
    await Promise.all(helpers.map((helper) => helper.releaseAll()));
    await rm(moved, { recursive: true, force: true });
  });

  it("goes on building in the folder's new place, with the same lock", async () => {
    const helper = startHelper();
    const before = await helper.act(infeed, "window-a", "take");
    expect(await helper.moveWorkspace(root, moved, modules, move)).toBe(true);
    expect(await helper.state({ root: moved, moduleId: "infeed" }, "window-a")).toEqual(before);
    // Its beat goes on there, so others still see it building.
    const theirs = startHelper({ you: { user: "Engineer B", computer: "Computer B" } });
    await expect.poll(async () => (await theirs.check({ root: moved, moduleId: "infeed" })).kind).toBe("theirs-alive");
    await helper.act({ root: moved, moduleId: "infeed" }, "window-a", "stop");
    expect((await theirs.check({ root: moved, moduleId: "infeed" })).kind).toBe("free");
  });

  it("keeps the order of what is asked for before and after the folder moved", async () => {
    const helper = startHelper();
    await helper.act(infeed, "window-a", "take");
    const order: string[] = [];
    let early: Promise<unknown> | undefined;
    // Asked for by the old place while the folder moves, so it waits behind the move. It takes a moment.
    const asked = async () => {
      early = helper.asBuilder(infeed, "window-a", async (held) => {
        await new Promise((done) => setTimeout(done, 50));
        order.push(held.root === moved ? "first in the new place" : `first in ${held.root}`);
      });
      await move();
    };
    expect(await helper.moveWorkspace(root, moved, modules, asked)).toBe(true);
    await helper.asBuilder({ root: moved, moduleId: "infeed" }, "window-a", () => void order.push("second"));
    await early;
    expect(order).toEqual(["first in the new place", "second"]);
  });

  it("leaves the folder while a teammate builds in it, or while a job of yours runs", async () => {
    const [mine, theirs] = [startHelper(), startHelper({ you: { user: "Engineer B", computer: "Computer B" } })];
    await theirs.act({ root, moduleId: "gripper" }, "window-b", "take");
    expect(await mine.moveWorkspace(root, moved, modules, move)).toBe(false);
    await theirs.act({ root, moduleId: "gripper" }, "window-b", "stop");
    await mine.act(infeed, "window-a", "take");
    working = true;
    expect(await mine.moveWorkspace(root, moved, modules, move)).toBe(false);
    expect((await mine.state(infeed, "window-a")).kind).toBe("mine");
  });

  it("moves while Kinora works in another workspace, and leaves the folder while she works in a machine of it", async () => {
    let worksIn = path.join(root, "..", "Another workspace");
    const helper = startHelper({ runs: { running: (module) => (module.root === worksIn ? "Gripper" : undefined), stopModule: () => {}, forgetModule: async () => {} } });
    await helper.act(infeed, "window-a", "take");
    expect(await helper.moveWorkspace(root, moved, modules, move)).toBe(true);
    worksIn = moved;
    expect(await helper.moveWorkspace(moved, root, modules, () => rename(moved, root))).toBe(false);
  });

  it("goes on building in the old place when the folder can't move", async () => {
    const helper = startHelper();
    await helper.act(infeed, "window-a", "take");
    await expect(helper.moveWorkspace(root, moved, modules, () => Promise.reject(new Error("open")))).rejects.toThrow("open");
    expect((await helper.state(infeed, "window-a")).kind).toBe("mine");
    await helper.act(infeed, "window-a", "stop");
    expect((await helper.state(infeed, "window-a")).kind).toBe("free");
  });
});

describe("your profile", () => {
  it("names you with your saved name and picture in the lock, the revision and the version, and a change shows from the next build", async () => {
    const first = { name: "Ana Lim", picture: { seed: "a1b2c3d4", colour: 3 } };
    await saveSettings({ profile: first });
    const helper = createBuilders({ timing: FAST_BEATS, jobs });
    helpers.push(helper);

    const taken = await helper.act(infeed, "window-a", "take");
    expect(taken).toMatchObject({ kind: "mine", lock: { builder: { ...currentPerson(), ...first } } });
    await helper.importStep(infeed, "window-a", { name: "a.stp", body: Readable.from([Buffer.from("ISO-10303-21;\n")]) }, new AbortController().signal);
    await helper.saveVersion(infeed, "window-a");
    expect((await listRevisions(root, "infeed"))[0].importedBy).toEqual({ ...currentPerson(), ...first });
    expect((await listVersions(root, "infeed"))[0].savedBy).toEqual({ ...currentPerson(), ...first });

    const second = { name: "Ana", picture: { seed: "e5f6a7b8", colour: 6 } };
    await saveSettings({ profile: second });
    await helper.act(infeed, "window-a", "stop");
    expect(await helper.act(infeed, "window-a", "take")).toMatchObject({ kind: "mine", lock: { builder: { ...currentPerson(), ...second } } });
  });
});
