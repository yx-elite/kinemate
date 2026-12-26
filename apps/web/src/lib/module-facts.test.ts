import { expect, it } from "vitest";
import { moduleFolder } from "./module-facts";

it("writes a module's folder the way its workspace's path is, with a short way to show it", () => {
  expect(moduleFolder({ path: "/Users/you/Work/Line.kinemate/", folder: "~/Work" }, "infeed")).toEqual({ path: "/Users/you/Work/Line.kinemate/modules/infeed", start: "~/Work/Line.kinemate", end: "/modules/infeed" });
  expect(moduleFolder({ path: "D:\\Work\\Line.kinemate", folder: "D:\\Work" }, "infeed")).toEqual({ path: "D:\\Work\\Line.kinemate\\modules\\infeed", start: "D:\\Work\\Line.kinemate", end: "\\modules\\infeed" });
  expect(moduleFolder({ path: "/Line.kinemate" }, "infeed").start).toBe("/Line.kinemate");
});
