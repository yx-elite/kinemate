import { describe, expect, it } from "vitest";
import { lookOverPlan } from "./look-over.ts";
import { massesOf } from "./loads.ts";
import { densityIn, densityOf } from "./materials.ts";
import { smallPlan } from "./plan.test-data.ts";
import { resolvePlan } from "./resolve.ts";
import { STOCK, stockPart } from "./stock.ts";

describe("what a material weighs", () => {
  it.each([
    ["S235JR, galvanized", 7.85],
    ["S235JR, painted", 7.85],
    ["Special steel", 7.85],
    ["NYLON", 1.14],
    ["S235JR", 7.85],
    ["C45", 7.85],
    ["C45E+H", 7.85],
    ["42CrMo4", 7.85],
    ["16MnCr5", 7.85],
    ["100Cr6", 7.85],
    ["11SMn30", 7.85],
    ["DC01", 7.85],
    ["Zinc-plated steel", 7.85],
    ["Steel, rubber coated", 7.85],
    ["Rubber coated steel", 7.85],
    ["E355", 7.85],
    ["1.2379", 7.85],
    ["EN AW-6082 T6", 2.7],
    ["EN AW-5083", 2.7],
    ["EN AW 7075 T6", 2.7],
    ["Aluminium", 2.7],
    ["Aluminum 6061", 2.7],
    ["AlMg3", 2.7],
    ["Anodized aluminium", 2.7],
    ["1.4301", 7.9],
    ["X5CrNi18-10", 7.9],
    ["Stainless steel", 7.9],
    ["Stainless steel 1.4305", 7.9],
    ["Spring steel 1.4310", 7.85],
    ["Ti6Al4V", 4.43],
    ["CuSn12", 8.8],
    ["Bronze CuSn8", 8.8],
    ["CuZn39Pb3", 8.45],
    ["Brass", 8.45],
    ["EN-GJL-250", 7.2],
    ["GG25", 7.2],
    ["Cast iron", 7.2],
    ["POM-C", 1.41],
    ["PE-HD 1000", 0.95],
    ["PE-UHMW", 0.95],
    ["PET-G", 1.38],
    ["PMMA GS", 1.19],
    ["Polycarbonate, clear", 1.2],
    ["PA6", 1.14],
    ["PA 6.6", 1.14],
    ["PA6-GF30", 1.14],
    ["PEEK", 1.31],
    ["PTFE", 2.18],
    ["NBR 70", 1.2],
    ["PU 95 Shore A", 1.2],
  ])("%s", (material, density) => expect(densityOf(material)).toBe(density));

  it.each(["Unobtainium", "as drawn", "Spallation target", "Petrol", "Painted"])("doesn't guess for %s", (material) => expect(densityOf(material)).toBeNull());

  it("goes by the colour only without a material", () => {
    expect(densityIn({ material: "S235JR", colour: "frame", kind: "made" })).toBe(7.85);
    expect(densityIn({ material: "S235JR", colour: "aluminium", kind: "made" })).toBe(7.85);
    expect(densityIn({ material: null, colour: "aluminium", kind: "made" })).toBe(2.7);
    expect(densityIn({ material: "Unobtainium", colour: "steel", kind: "made" })).toBeNull();
  });
});

/** The small plan with another material and colour for its slide. */
const slideOf = (material: string, colour: "frame" | "steel") => ({ ...smallPlan(), parts: smallPlan().parts.map((part) => (part.id === "slide" ? { ...part, kind: "made" as const, material, colour } : part)) });
const kgOf = (plan: ReturnType<typeof slideOf>) => massesOf(resolvePlan(plan).machine!).filter(({ copy }) => copy.startsWith("slide")).reduce((sum, { kg }) => sum + kg, 0);

it("weighs steel as steel in the sums, whatever its colour", () => {
  expect(kgOf(slideOf("S235JR", "frame"))).toBeCloseTo(kgOf(slideOf("S235JR", "steel")), 6);
  expect(kgOf(slideOf("S235JR", "frame")) / kgOf(slideOf("EN AW-6082 T6", "frame"))).toBeCloseTo(7.85 / 2.7, 3);
});

it("says that it doesn't know a material", () => {
  const faults = (material: string) => lookOverPlan(slideOf(material, "steel")).faults.filter(({ text }) => text.includes("doesn't know the material"));
  expect(faults("Unobtainium")).toMatchObject([{ check: "sums", about: "slide" }]);
  expect(faults("S235JR")).toEqual([]);
});

it("knows every material of the parts we can buy", () => {
  const named = Object.keys(STOCK).flatMap((item) => {
    try {
      return stockPart(item, {}).material ?? [];
    } catch {
      return [];
    }
  });
  for (const material of named) expect(densityOf(material), material).not.toBeNull();
});
