import { describe, expect, it } from "vitest";
import { Person, shownName } from "./person.ts";

describe("Person", () => {
  it("reads a person saved before names and pictures, and shows their user name", () => {
    const old = Person.parse({ user: "ana", computer: "Desk 4" });
    expect(old).toEqual({ user: "ana", computer: "Desk 4" });
    expect(shownName(old)).toBe("ana");
  });

  it("shows the display name when there is one", () => {
    expect(shownName(Person.parse({ user: "ana", computer: "Desk 4", name: " Ana Lim ", picture: { seed: "x", colour: 7 } }))).toBe("Ana Lim");
  });

  it("refuses a colour past the eighth pastel", () => {
    expect(Person.safeParse({ user: "ana", computer: "Desk 4", picture: { seed: "x", colour: 8 } }).success).toBe(false);
  });
});
