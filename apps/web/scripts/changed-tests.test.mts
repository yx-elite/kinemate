import { execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { E2E, gitLists, pickTests, playwrightArgs, splitNames } from "./changed-tests.mts";

describe("splitNames", () => {
  it("splits on the zero byte and keeps every name as it is", () => {
    expect(splitNames("a.ts\0 space .ts\0écran.tsx\0")).toEqual(["a.ts", " space .ts", "écran.tsx"]);
    expect(splitNames("")).toEqual([]);
  });
});

describe("gitLists on a real repo", () => {
  const repo = mkdtempSync(path.join(tmpdir(), "kinemate-changed-"));
  afterAll(() => rmSync(repo, { recursive: true, force: true }));
  const git = (...args: string[]) => execFileSync("git", ["-c", "user.name=test", "-c", "user.email=test@example.com", "-c", "commit.gpgsign=false", ...args], { cwd: repo, encoding: "utf8" });

  it("lists a moved file at both places, and a name in another script without quotes", () => {
    git("init", "-q", "-b", "main");
    mkdirSync(path.join(repo, "settings"));
    writeFileSync(path.join(repo, "settings", "moved.tsx"), "export const moved = 1;\n".repeat(20));
    git("add", ".");
    git("commit", "-q", "-m", "start");
    git("checkout", "-q", "-b", "work");
    mkdirSync(path.join(repo, "home"));
    renameSync(path.join(repo, "settings", "moved.tsx"), path.join(repo, "home", "moved.tsx"));
    git("add", "-A");
    git("commit", "-q", "-m", "move");
    writeFileSync(path.join(repo, "écran.tsx"), "new\n");

    const files = gitLists("main").flatMap((args) => splitNames(git(...args)));
    expect(new Set(files)).toEqual(new Set(["settings/moved.tsx", "home/moved.tsx", "écran.tsx"]));
    // Real git commands, which start slowly on Windows.
  }, 30_000);
});

describe("pickTests", () => {
  const sources = {
    "helpers.ts": "export const x = 1;",
    "provider.ts": 'import { ask } from "./helpers";',
    "motion-page.ts": 'import { ready } from "./helpers";',
    "global-setup.ts": "export default () => {};",
    "model.spec.ts": 'import { readSettings } from "./provider";',
    "motion.spec.ts": 'import { a } from "./motion-page";\nimport { b } from "./provider";',
    "smoke.spec.ts": 'import { test } from "@playwright/test";',
    "board.spec.tsx": 'import { test } from "@playwright/test";',
  };

  it("runs a changed test file by its name, .spec.tsx too, but not one you deleted", () => {
    const picked = pickTests([`${E2E}smoke.spec.ts`, `${E2E}board.spec.tsx`, `${E2E}gone.spec.ts`], sources);
    expect(picked.testFiles).toEqual(["board.spec.tsx", "smoke.spec.ts"]);
    expect(picked.why.size).toBe(0);
    expect(picked.shared).toEqual([]);
  });

  it("runs the test files that import a changed helper, also through another helper", () => {
    expect(pickTests([`${E2E}provider.ts`], sources).testFiles).toEqual(["model.spec.ts", "motion.spec.ts"]);
    expect(pickTests([`${E2E}motion-page.ts`], sources).testFiles).toEqual(["motion.spec.ts"]);
    expect(pickTests([`${E2E}helpers.ts`], sources).testFiles).toEqual(["model.spec.ts", "motion.spec.ts"]);
  });

  it("treats a helper no test imports as shared", () => {
    expect(pickTests([`${E2E}global-setup.ts`], sources).shared).toEqual([`${E2E}global-setup.ts`]);
  });

  it("picks the areas of the map, and both places of a moved file", () => {
    const picked = pickTests(["apps/web/src/components/settings/moved.tsx", "apps/web/src/components/home/moved.tsx", "docs/viewer.md"], sources);
    expect([...picked.why.keys()].sort()).toEqual(["@home", "@settings"]);
    expect(picked.shared).toEqual([]);
    expect(picked.testFiles).toEqual([]);
  });

  it("picks the teamwork tests for the module Overview page", () => {
    const picked = pickTests(["apps/web/src/app/(app)/workspaces/[id]/modules/[module]/page.tsx"], sources);
    expect([...picked.why.keys()]).toContain("@teamwork");
  });
});

describe("playwrightArgs", () => {
  it("greps the areas and test files, and leaves out the @local tests", () => {
    expect(playwrightArgs(new Set(["@chat"]), ["a.spec.ts"], ["--list"])).toEqual([
      "test",
      "--grep",
      "@chat\\b|(^|[ /])a\\.spec\\.ts",
      "--grep-invert",
      "@local",
      "--pass-with-no-tests",
      "--list",
    ]);
  });

  it("joins your own --grep-invert to the @local one, in every way you can write it", () => {
    for (const own of [["--grep-invert", "@share"], ["--grep-invert=@share"], ["-G", "@share"], ["-G@share"]]) {
      const args = playwrightArgs(new Set(["@model"]), [], [...own, "--list"]);
      expect(args.filter((arg) => arg === "--grep-invert")).toHaveLength(1);
      expect(args[args.indexOf("--grep-invert") + 1]).toBe("@local|(?:@share)");
      expect(args.at(-1)).toBe("--list");
    }
  });

  it("has no --grep when every area runs", () => {
    const all = new Set(["@home", "@welcome", "@settings", "@model", "@look", "@motion", "@chat", "@versions", "@teamwork", "@desktop"] as const);
    expect(playwrightArgs(all, [], [])).toEqual(["test", "--grep-invert", "@local", "--pass-with-no-tests"]);
  });
});
