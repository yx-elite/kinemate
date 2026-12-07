import { ModuleNotFoundError } from "@kinemate/workspace";
import { expect, it } from "vitest";
import { moduleOf } from "./module-ref";

it("refuses a module id that would reach outside the workspace", async () => {
  for (const moduleParam of ["..", "..%2Foutside", "a%2Fb", "", "%2E%2E"]) {
    await expect(moduleOf({ id: crypto.randomUUID(), module: moduleParam })).rejects.toBeInstanceOf(ModuleNotFoundError);
  }
});
