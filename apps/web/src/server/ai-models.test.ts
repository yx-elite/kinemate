import path from "node:path";
import { beforeEach, expect, it, vi } from "vitest";
import { GET as models } from "@/app/api/ai/models/route";
import { POST as check } from "@/app/api/provider/check/route";
import { GET as account } from "@/app/api/usage/account/route";
import { saveProvider } from "@kinemate/workspace";
import { tempHome } from "./temp-home";

/** Who the stand-in Codex is signed in as now. */
let person: string;
/** How often it was asked, for its models and for its plan. */
let asked: number;

vi.mock("@kinemate/ai", async (original) => ({
  ...(await original<typeof import("@kinemate/ai")>()),
  adapterFor: () => ({
    connect: async () => ({ kind: "codex", program: "/fake/codex", yourHome: "/fake", account: "chatgpt", via: "sign-in" }),
    listModels: async () => (asked++, [{ id: `model-of-${person}`, name: "Model", about: "", efforts: [] }]),
    readPlan: async () => (asked++, { plan: "ChatGPT", email: `${person}@example.org`, limits: [], extraUsage: null }),
  }),
}));

const home = tempHome();
beforeEach(async () => {
  vi.stubEnv("KINEMATE_CODEX_PATH", path.join(home(), "no-such-program"));
  await saveProvider({ kind: "codex" });
  person = "first";
  asked = 0;
});

const ADDRESS = "http://127.0.0.1:3000";
const headers = { host: "127.0.0.1:3000", origin: ADDRESS, "content-type": "application/json" };
const none = { params: Promise.resolve({}) };
const shown = async () => {
  const list = await (await models(new Request(`${ADDRESS}/api/ai/models?kind=codex`, { headers }), none)).json();
  const { plan } = await (await account(new Request(`${ADDRESS}/api/usage/account`, { headers }), none)).json();
  return [list[0].id, plan.email];
};

it("shows the models and the plan of the account you use now, once a test in Settings ran after you signed in with another one", async () => {
  expect(await shown()).toEqual(["model-of-first", "first@example.org"]);
  expect(await shown()).toEqual(["model-of-first", "first@example.org"]);
  // Both were kept: each ask starts the AI's program.
  expect(asked).toBe(2);

  person = "second";
  await check(new Request(`${ADDRESS}/api/provider/check`, { method: "POST", headers, body: JSON.stringify({ mode: "codex", step: "installed" }) }), none);
  expect(await shown()).toEqual(["model-of-second", "second@example.org"]);
});
