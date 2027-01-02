import { existsSync } from "node:fs";
import { readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import type { MakeOptions } from "@kinemate/schema";
import { addModule, createWorkspace, modulePaths } from "@kinemate/workspace";
import { beforeEach, expect, it, vi } from "vitest";
import { POST as say } from "@/app/api/workspaces/[id]/modules/[module]/make/say/route";
import { createBuilders, helperBuilders } from "./builders";
import { makeNews, makeOf, startDesign } from "./make";
import type { ModuleRef } from "./module-ref";
import { ADDRESS, headers, paramsOf, window } from "./module-ways";
import { tempHome } from "./temp-home";

// Two people on one shared folder. This helper is Ana's; Ben's is only his lock and the files he writes. The AI is a stand-in that
// works until it is stopped, and tells when.

const ai = vi.hoisted(() => ({ runs: [] as { stopped: boolean; folder: string }[], asked: 0 }));
vi.mock("@kinemate/ai", async (real) => ({
  ...(await real<object>()),
  runMaking: ({ signal, folder }: { signal: AbortSignal; folder: string }) =>
    new Promise((resolve) => {
      const run = { stopped: false, folder };
      ai.runs.push(run);
      signal.addEventListener("abort", () => {
        run.stopped = true;
        resolve({ end: "stopped", seconds: 1, cost: { tokens: { in: 0, out: 0, cacheRead: 0, cacheWrite: 0 }, usd: 0, usdExact: false } });
      });
    }),
}));
vi.mock("./ai-runs", async (real) => ({ ...(await real<object>()), connectionOf: async () => (ai.asked++, { kind: "claude-code" }) }));

vi.mock("@kinemate/geometry", async (real) => ({ ...(await real<object>()), findPython: async () => "python" }));

const home = tempHome();
const ana: MakeOptions = { auto: true, builders: 3, suppliers: { air: "auto" } };
let workspace: { id: string; path: string };
let infeed: ModuleRef;
beforeEach(async () => {
  vi.stubEnv("KINEMATE_MAKE", "1");
  ai.runs.length = ai.asked = 0;
  workspace = await createWorkspace(home(), "Line");
  const { id } = await addModule(workspace.path, "Infeed");
  infeed = { root: workspace.path, moduleId: id };
});

const file = () => path.join(modulePaths(infeed.root, infeed.moduleId).make, "make.json");
const saved = async () => JSON.parse(await readFile(file(), "utf8")) as { chat: { message?: string }[]; options: MakeOptions; running: boolean };
const building = () => helperBuilders().act(infeed, window, "take");
/** Ana began a design, and builds no more. */
async function anaDesigned() {
  await building();
  (await makeOf(infeed, window)).setOptions(ana);
  await expect.poll(() => existsSync(file())).toBe(true);
  await helperBuilders().act(infeed, window, "stop");
}
/** Ben works on the design and leaves: his words stand in the file. */
async function benWrites(words: string) {
  const ben = createBuilders({ you: { user: "Ben", computer: "Lab" } });
  await ben.act(infeed, "ben", "take");
  const was = await saved();
  await writeFile(file(), JSON.stringify({ ...was, chat: [{ type: "turn", message: words, find: false, at: 1 }] }));
  await ben.releaseAll();
}
/** Waits until Ana's run is on and saved. */
async function works() {
  await expect.poll(() => ai.runs.length).toBe(1);
  await expect.poll(async () => (existsSync(file()) ? (await saved()).chat.length : 0)).toBe(1);
}

it("never writes an old design over what somebody else made since", async () => {
  await anaDesigned();
  // Ana's page goes on looking.
  await makeNews(infeed, 0, 0);
  await benWrites("A lift.");

  await building();
  (await makeOf(infeed, window)).setOptions({ ...ana, builders: 2 });
  await expect.poll(async () => (await saved()).options.builders).toBe(2);
  expect((await saved()).chat).toMatchObject([{ message: "A lift." }]);
});

it("shows a page that only looks what somebody else wrote", async () => {
  await anaDesigned();
  const { version } = await makeNews(infeed, 0, 0);
  const next = makeNews(infeed, version, 8000);
  await benWrites("A lift.");
  expect((await next).state.chat).toMatchObject([{ message: "A lift." }]);
}, 15_000);

it("stops Kinora and writes nothing more once somebody else takes over", async () => {
  await building();
  void (await makeOf(infeed, window)).say("A shelf.", [], ana);
  await works();
  // Her computer stood still for a while, and Ben took over.
  const { lock } = modulePaths(infeed.root, infeed.moduleId);
  await writeFile(lock, JSON.stringify({ ...JSON.parse(await readFile(lock, "utf8")), token: crypto.randomUUID(), builder: { user: "Ben", computer: "Lab" } }));
  await writeFile(file(), JSON.stringify({ ...(await saved()), chat: [{ type: "turn", message: "A lift.", find: false, at: 1 }], running: false }));
  const his = await readFile(file(), "utf8");

  // Her page asks for the lock, as it does all the time.
  await helperBuilders().state(infeed, window);
  await expect.poll(() => ai.runs[0]!.stopped).toBe(true);
  await sleep(300);
  expect(await readFile(file(), "utf8")).toBe(his);
  expect((await makeNews(infeed, 0, 0)).state.chat).toMatchObject([{ message: "A lift." }]);
});

it("ends Kinora's work with the infeed, and a new one of the same name starts empty", async () => {
  await building();
  void (await makeOf(infeed, window)).say("A shelf.", [], ana);
  await works();
  await helperBuilders().deleteModule(infeed, workspace.id);
  expect(ai.runs[0]!.stopped).toBe(true);
  expect(existsSync(ai.runs[0]!.folder)).toBe(false);
  await sleep(300);
  expect(await readdir(path.join(infeed.root, "modules"))).toEqual([]);

  expect((await addModule(workspace.path, "Infeed")).id).toBe(infeed.moduleId);
  expect((await makeNews(infeed, 0, 0)).state.chat).toEqual([]);
});

it("refuses a message while Kinora works, and says so", async () => {
  await building();
  const send = (message: string) => say(new Request(`${ADDRESS}/api/x`, { method: "POST", headers, body: JSON.stringify({ window, message, pictures: [], options: ana }) }), paramsOf(workspace.id) as never);
  expect((await send("A shelf.")).status).toBe(200);
  await works();
  const refused = await send("Make it blue.");
  expect(refused.status).toBe(409);
  expect(await refused.json()).toMatchObject({ error: { code: "KINORA_BUSY" } });
});

it("asks the switch before it starts anything", async () => {
  vi.stubEnv("KINEMATE_MAKE", "");
  const add = vi.fn();
  await expect(startDesign(workspace.id, add, workspace.path, window, { message: "A shelf.", pictures: [], options: ana })).rejects.toMatchObject({ code: "NOT_FOUND" });
  expect(add).not.toHaveBeenCalled();
  expect(ai.asked).toBe(0);
});
