import { describe, expect, it } from "vitest";
import { moduleIdFor, moduleNameProblem, nameProblem } from "./names.ts";

describe("nameProblem", () => {
  it("accepts an ordinary name, and ignores spaces around it", () => {
    expect(nameProblem("  Line A  ")).toBeNull();
    expect(nameProblem("Förderband 2")).toBeNull();
  });

  it.each(["a<b", "a>b", "a:b", 'a"b', "a/b", "a\\b", "a|b", "a?b", "a*b"])("refuses %s, which Windows doesn't allow", (name) => {
    expect(nameProblem(name)).toMatch(/can't use these characters/);
  });

  it.each(["", "   ", "Line.", ".hidden", "tab\there", "CON", "con", "Aux.txt", "COM1", "lpt9", "x".repeat(101)])("refuses %j", (name) => {
    expect(nameProblem(name)).not.toBeNull();
  });
});

describe("module names", () => {
  it("gives Infeed and infeed the same folder", () => {
    expect(moduleIdFor("Infeed")).toBe(moduleIdFor("infeed"));
    expect(moduleIdFor("  INFEED ")).toBe("infeed");
  });

  it("puts a dash between words and keeps letters from any language", () => {
    expect(moduleIdFor("Pick & Place")).toBe("pick-place");
    expect(moduleIdFor("Förderband 2")).toBe("förderband-2");
  });

  it("refuses a name whose folder would be empty or reserved by Windows", () => {
    expect(moduleNameProblem("+++")).toMatch(/letter or number/);
    expect(moduleNameProblem("con-")).toMatch(/Windows keeps/);
    expect(moduleNameProblem("Gripper")).toBeNull();
  });
});
