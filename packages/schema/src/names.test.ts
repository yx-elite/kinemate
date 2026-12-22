import { describe, expect, it } from "vitest";
import { moduleIdFor, moduleNameProblem, nameEnding, nameProblem } from "./names.ts";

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

it("puts the version after a name, and cuts only the name so the whole stays allowed", () => {
  expect(nameEnding("Conveyor", "v003")).toBe("Conveyor v003");
  const long = nameEnding("a".repeat(100), "v003");
  expect(long.endsWith("a v003")).toBe(true);
  expect(nameProblem(long)).toBeNull();
  // The cut would fall inside the emoji: it goes as a whole.
  expect(nameEnding(`${"a".repeat(94)}😀abc`, "v003")).toBe(`${"a".repeat(94)} v003`);
});
