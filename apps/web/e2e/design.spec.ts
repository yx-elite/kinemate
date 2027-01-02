import path from "node:path";
import { stopProgram, type StartedProgram } from "@kinemate/programs";
import type { MakeState } from "@kinemate/schema";
import { expect, type Locator, type Page, test } from "@playwright/test";
import { swingArm } from "../../../packages/make/src/concept/concept.test-data";
import { smallPlan } from "../../../packages/make/src/plan.test-data";
import { fourthPort } from "../playwright.config";
import { startHelper } from "./extra-helper";
import { ask, freshLine } from "./helpers";

// A helper with the Design page turned on. The page's news and who builds are answered here, so nobody thinks and nothing is built.
const helper = `http://127.0.0.1:${fourthPort}`;
let server: StartedProgram | undefined;
const line = freshLine("design");

test.beforeAll(async () => {
  test.setTimeout(120_000);
  server = await startHelper(fourthPort, path.resolve(".cache", "e2e-home-design"), { KINEMATE_USER: "Engineer D", KINEMATE_COMPUTER: "Computer D", KINEMATE_MAKE: "1" });
});
test.beforeEach(async () => {
  await ask(helper, "workspaces/open", { path: line.workspace.path });
});
test.afterAll(() => stopProgram(server?.child));

const plan = smallPlan();
const concept = { name: "Arm", needs: [], ideas: [swingArm()], only: "One is enough." };
const later = { concept, chosen: "swing_arm", layout: plan, plan };
const STEPS: Record<string, Partial<MakeState>> = {
  concept: { stage: "plan", step: "concept", concept },
  layout: { ...later, stage: "plan", step: "layout" },
  details: { ...later, stage: "plan", step: "details" },
  done: { ...later, stage: "done", step: "details", built: true, revision: "rev01" },
};
/** The longest the builder's button can say: another person with a long name, and your own other window. */
const BUILDERS = {
  "another person": { kind: "theirs-alive", user: "Maximiliane Katzenberger-Hohenstein" },
  "your other window": { kind: "mine-other-window", user: "Engineer D" },
};

async function show(page: Page, state: Partial<MakeState>, { kind, user }: { kind: string; user: string }, more: object = {}) {
  await page.route(/\/modules\/infeed\/make\?seen=/, async (route) => {
    // The news after the first one never comes.
    if (!route.request().url().endsWith("seen=0")) return;
    const news = await (await route.fetch()).json();
    await route.fulfill({ json: { ...news, ...more, state: { ...news.state, ...state } } });
  });
  const lock = { format: 1, token: "76e9426b-a194-4bfd-90d6-f1391fb4103b", builder: { user, computer: "Workshop" }, since: "2027-01-02T09:40:12.801Z", takenOverFrom: null };
  await page.route(/\/modules\/infeed\/lock/, (route) => route.fulfill({ json: { kind, lock } }));
  await page.goto(`${helper}/workspaces/${line.workspace.id}/modules/infeed/make`);
  await expect(page.locator("[data-make] [data-cell]").first()).toBeVisible();
}

/** Every two controls of the rows that lie on each other, and every one that is out of the window or under something else. */
const collisions = (page: Page) =>
  page.evaluate(() => {
    const seen = (box: DOMRect) => box.width > 1 && box.height > 1;
    const controls = [...document.querySelectorAll<HTMLElement>("[data-make] [data-cell] :is(button, a[href], [role=radio], [role=slider], h1)")].filter((one) => seen(one.getBoundingClientRect()) && getComputedStyle(one).visibility !== "hidden");
    const nameOf = (one: HTMLElement) => one.getAttribute("aria-label") ?? one.textContent;
    return controls.flatMap((one, k) => {
      const a = one.getBoundingClientRect();
      const top = document.elementFromPoint((a.left + a.right) / 2, (a.top + a.bottom) / 2);
      return [
        ...(a.left < 0 || a.right > innerWidth ? [`${nameOf(one)} is out of the window`] : []),
        ...(top && !one.contains(top) && !top.contains(one) ? [`${nameOf(one)} is under something`] : []),
        ...controls.slice(k + 1).flatMap((other) => {
          if (one.contains(other) || other.contains(one)) return [];
          const b = other.getBoundingClientRect();
          return Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1 ? [`${nameOf(one)} lies on ${nameOf(other)}`] : [];
        }),
      ];
    });
  });

for (const [step, state] of Object.entries(STEPS))
  test(`no two controls of the Design page lie on each other: ${step}`, { tag: ["@design"] }, async ({ page }) => {
    test.setTimeout(90_000);
    for (const [who, builder] of Object.entries(BUILDERS)) {
      await show(page, state, builder);
      for (const shut of [false, true]) {
        await page.evaluate((right) => localStorage.setItem("km-panels-make", JSON.stringify({ right })), shut);
        await page.reload();
        await expect(page.locator("[data-make] [data-cell]").first()).toBeVisible();
        for (const width of [1710, 1440, 1280, 1100, 900, 390]) {
          await page.setViewportSize({ width, height: 900 });
          // The rows glide to their new places first.
          await expect.poll(() => collisions(page), { message: `${step}, ${width} px, ${shut ? "panels shut" : "panels open"}, ${who} builds`, timeout: 4_000 }).toEqual([]);
        }
      }
      await page.unrouteAll({ behavior: "ignoreErrors" });
    }
  });

test("the bar at the foot stays in the middle, and its timeline is there only with something to play", { tag: ["@design"] }, async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await show(page, STEPS.done!, BUILDERS["your other window"]);
  const looks = page.locator("[data-make] [data-cell]");
  const timeline = page.locator("[data-timeline]");
  const middleOf = (element: Locator) => element.evaluate((own) => own.getBoundingClientRect().left + own.getBoundingClientRect().width / 2);
  await looks.getByRole("radio", { name: "Drawing" }).click();
  await expect(timeline).toHaveAttribute("inert");
  // The switch alone stands where the middle of the whole bar is.
  const bar = looks.filter({ has: timeline });
  await expect.poll(async () => Math.abs((await middleOf(looks.getByRole("radiogroup", { name: "View" }))) - (await middleOf(bar)))).toBeLessThan(3);
  const middle = await middleOf(bar);
  for (const look of ["3D", "Replay", "Drawing"]) {
    await looks.getByRole("radio", { name: look }).click();
    await expect(looks.getByRole("radio", { name: look })).toBeChecked();
    if (look === "Drawing") await expect(timeline).toHaveAttribute("inert");
    else await expect(timeline.getByRole("button", { name: /Play|Pause/ })).toBeVisible();
    expect(await middleOf(bar)).toBe(middle);
  }
});

test("what plays has its button, its line and its seconds on the Concept page too, where no switch stands beside it", { tag: ["@design"] }, async ({ page }) => {
  await show(page, STEPS.concept!, BUILDERS["your other window"]);
  const cycle = page.locator("[data-cycle]");
  const sketch = page.getByRole("img", { name: "How the machine works, as a sketch" });
  for (const width of [1710, 1280]) {
    await page.setViewportSize({ width, height: 932 });
    await expect(cycle.getByRole("button", { name: /Play|Pause/ })).toBeVisible();
    await expect(cycle.getByText(/ s$/)).toBeVisible();
    await expect.poll(async () => (await cycle.boundingBox())?.width ?? 0).toBeGreaterThan(200);
    // The sketch and the names of its views stay clear of the panels beside it.
    await expect(async () => {
      const room = (await sketch.boundingBox())!;
      const taken = await sketch.evaluate((svg) => {
        const boxes = [...svg.querySelectorAll("path, text")].map((one) => one.getBoundingClientRect());
        return { left: Math.min(...boxes.map((box) => box.left)), right: Math.max(...boxes.map((box) => box.right)) };
      });
      expect(taken.left - room.x).toBeGreaterThan(40);
      expect(room.x + room.width - taken.right).toBeGreaterThan(40);
    }).toPass({ timeout: 4_000 });
  }
});

test("a message Kinora can't take now stays in the box, and a design that isn't saved says so", { tag: ["@design"] }, async ({ page }) => {
  // She began in another window: this page doesn't know it yet.
  await page.route(/\/modules\/infeed\/make\/say/, (route) => route.fulfill({ status: 409, json: { error: { code: "KINORA_BUSY", message: "Kinora is still working." } } }));
  await show(page, { ...STEPS.details, running: false }, { kind: "mine", user: "Engineer D" }, { unsaved: "This design is not saved. The disk is full." });
  await expect(page.getByText("This design is not saved. The disk is full.")).toBeVisible();
  const box = page.getByPlaceholder(/say what to change/i);
  await box.fill("Make the table 50 mm wider.");
  await box.press("Enter");
  await expect(page.getByText("Kinora is still working.")).toBeVisible();
  await expect(box).toHaveValue("Make the table 50 mm wider.");
});
