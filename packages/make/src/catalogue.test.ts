import { afterEach, describe, expect, it, vi } from "vitest";
import iso from "./catalogue/iso.json" with { type: "json" };
import pba from "./catalogue/pba.json" with { type: "json" };

/** Another maker, in inches: nothing but data. Its profile is as wide as it is strong in round numbers, so each sum can be done by head. */
const SLOT = { id: "other.5-16", wide: 0.32, cell: 1.5, lip: 0.1, line: [[0, 0.16], [0.1, 0.16], [0.1, 0.4], [0.3, 0.4], [0.5, 0.2]] };
const ROD = {
  kind: "profile", id: "other.1515", code: "1515", size: "1.5x1.5 in", w: 1.5, d: 1.5, type: "standard", slot: SLOT.id, thread: "M8", threadDeep: 1, longest: 240, area: 1, ix: 0.25, iy: 0.25, wx: 0.3333, wy: 0.3333,
  section: { slot: [[0.2, 0.25, 0], [0.4, 0.45, 0], [0.4, 0.65, 0], [0.16, 0.65, 0], [0.16, 0.75, 0]], r: 0.1, core: 0.26 }, source: "other.example/1515",
};
const other = { maker: "Other Maker", short: "Other", supplies: ["profiles"], region: "US", unit: "inch", about: "Made up for this test.", metal: pba.metal, slots: [SLOT], entries: [ROD] };

/** The catalogue with these makers, and what reads it. */
async function withMakers(...makers: unknown[]) {
  vi.resetModules();
  vi.doMock("./catalogue/files.ts", () => ({ MAKERS: makers, STANDARDS: [iso] }));
  return { ...(await import("./catalogue.ts")), ...(await import("./profiles.ts")), ...(await import("./stock.ts")) };
}
afterEach(() => vi.doUnmock("./catalogue/files.ts"));

describe("another maker", () => {
  it("is one more file: its profile is found, drawn in mm and named as its own", async () => {
    const { stockPart, profilesFor, stockWords } = await withMakers(pba, other);
    const made = stockPart("profile", { entry: "other.1515", length: 500 });
    expect([made.name, made.maker, made.source]).toEqual(["Profile 1515 x 500", "Other", "Other Maker, drawing 1515, other.example/1515"]);
    expect(made.sizes).toMatchObject({ w: 38.1, cell: 38.1, lip: 2.54, slot: "other.5-16", area: 645.16, ix: 104057.86 });
    expect(made.blocks).toEqual([{ shape: "box", from: [-19.05, -19.05, 0], to: [19.05, 19.05, 500] }]);
    expect(profilesFor({ slot: 8.128 })).toEqual(['entry "other.1515": Other 1515, 1.5x1.5 in standard, slot 8.128 mm, 1.7 kg/m']);
    // The usual one stays, and the words about a kind don't grow with each maker.
    expect(stockPart("profile", { size: "40x40", length: 500 }).maker).toBe("PBA");
    expect(stockWords("profile")).not.toContain("1.5x1.5");
  });

  it("gets no nut and no gusset of another's slot", async () => {
    const { resolvePlan } = (await withMakers(pba, other), await import("./resolve.ts"));
    const { NO_PLAN } = await import("./plan-change.ts");
    const profile = (id: string, chosen: Record<string, string>, place: { port: string; on: string }) => ({ id, name: id, kind: "bought" as const, does: "Is there.", colour: "aluminium" as const, stock: { item: "profile", with: { length: 400, ...chosen } }, places: [place] });
    const parts = [profile("post", { size: "40x40" }, { port: "start", on: "ground" }), profile("beam", { entry: "other.1515" }, { port: "start", on: "post.right" })];
    expect(resolvePlan({ ...NO_PLAN, parts, screws: [{ id: "corner", bracket: "gusset", through: "beam", into: "post" }] }).problems[0]!.text).toContain("no gusset for the slots of both");
  });
});

describe("the one that fits best", () => {
  it("is the lightest that holds, with its sag and stress, and names those that are too weak", async () => {
    const { profilesFor, profileOf } = await withMakers(pba);
    const [first, ...rest] = profilesFor({ load: 400, span: 800 });
    // By hand: 400 N in the middle of 800 mm of PS3030-8, with its own weight.
    const { area, ix, wx } = profileOf("pba.ps3030-8")!;
    const own = area * 800 * 2.7e-6 * 9.81;
    const sag = (400 * 800 ** 3) / (48 * 70_000 * ix) + (5 * own * 800 ** 3) / (384 * 70_000 * ix);
    expect(rest.concat(first!).find((row) => row.includes("ps3030"))).toContain(`too weak: pushed along x it bends ${Number(sag.toPrecision(2))} mm with ${Number(((400 * 800) / 4 / wx + (own * 800) / 8 / wx).toPrecision(2))} N/mm²`);
    expect(first).toContain("pba.ps4040l-8");
    expect(first).toContain("holds");
    expect(profilesFor({ size: "50x50" })).toEqual(["There is no such profile in the catalogue."]);
  });
});

describe("a file with a fault in it", () => {
  const [profile, ...others] = pba.entries;
  it.each([
    ["a number is missing", { ...pba, entries: [{ ...profile, area: undefined }] }, /File 1 of the catalogue/],
    ["a size is no length", { ...pba, entries: [{ ...profile, w: -30 }] }, /File 1 of the catalogue/],
    ["a name is not known", { ...pba, entries: [{ ...profile, weight: 3 }] }, /File 1 of the catalogue/],
    ["two have one id", { ...pba, entries: [profile, profile, ...others] }, /"pba.ps3030-8" is twice/],
    ["a slot is not there", { ...pba, entries: [{ ...profile, slot: "pba.10-45" }] }, /names a slot "pba.10-45"/],
  ])("is refused when %s", async (_, file, why) => {
    await expect(withMakers(file)).rejects.toThrow(why);
  });
});
