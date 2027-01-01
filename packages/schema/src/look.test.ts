import { describe, expect, it } from "vitest";
import { filmHides } from "./film-hiding.ts";
import { allTours, asLookFile, BACKGROUND_DEFAULTS, backedBy, dollyOf, Factory, FACTORY_DEFAULTS, FIRST_TOUR, gradedBy, keptTours, laidOutBy, LEVELS, LIGHT_DEFAULTS, Light, litBy, liveStyle, LookFile, Quality, styledBy, SUNS, TOURS_MAX, toursOf, VisualStyle, walkOf } from "./look.ts";

describe("litBy", () => {
  it("lights a module nobody changed with the defaults and the default sun's place", () => {
    expect(litBy()).toEqual({ ...LIGHT_DEFAULTS, ...SUNS[LIGHT_DEFAULTS.sun] });
    expect(litBy({})).toEqual(litBy());
  });

  it("stands the sun where the chosen one stands", () => {
    expect(litBy({ sun: "backlit" })).toMatchObject({ sun: "backlit", ...SUNS.backlit });
  });

  it("lets a direction or height set by hand win over the chosen sun's", () => {
    expect(litBy({ sun: "morning", sunHeight: 70 })).toMatchObject({ sunHeight: 70, sunDirection: SUNS.morning.sunDirection });
  });
});

describe("Light", () => {
  it("takes any part of the settings, and refuses a value outside its limits or an unknown scene", () => {
    expect(Light.safeParse({ scene: "warehouse", brightness: 1.2 }).success).toBe(true);
    expect(Light.safeParse({ brightness: 9 }).success).toBe(false);
    expect(Light.safeParse({ scene: "beach" }).success).toBe(false);
    expect(Light.safeParse({ sunColour: "red" }).success).toBe(false);
  });

  it("is optional in look.json, so a file from before the light settings still reads", () => {
    expect(LookFile.parse({ format: 1 })).toEqual({ format: 1 });
    // Saved views are a list in the builder's order, each with an id, a name and a camera.
    const view = { id: "a1", name: "Infeed", position: [1, -2, 0.5], target: [0, 0, 0.2] };
    const many = Array.from({ length: 12 }, (_, at) => ({ ...view, id: `v${at}` }));
    expect(LookFile.parse({ format: 1, views: many }).views).toHaveLength(12);
    expect(() => LookFile.parse({ format: 1, views: [view, view] })).toThrow();
    expect(() => LookFile.parse({ format: 1, views: [{ ...view, name: " " }] })).toThrow();
    // A view may say the parts it is for; an empty list says nothing, so it is refused.
    expect(LookFile.parse({ format: 1, views: [{ ...view, parts: ["Machine/Lift"] }] }).views?.[0]?.parts).toEqual(["Machine/Lift"]);
    expect(() => LookFile.parse({ format: 1, views: [{ ...view, parts: [] }] })).toThrow();
    // A view may cut the machine: by a plane whose normal is one unit long.
    const cut = { normal: [0, 0, 1], at: 0.25 };
    expect(LookFile.parse({ format: 1, views: [{ ...view, cut }] }).views?.[0]?.cut).toEqual(cut);
    expect(() => LookFile.parse({ format: 1, views: [{ ...view, cut: { ...cut, normal: [0, 0, 2] } }] })).toThrow();
    expect(() => LookFile.parse({ format: 1, views: [{ ...view, cut: { ...cut, at: Number.NaN } }] })).toThrow();
  });
});

describe("the showcase tours", () => {
  const shots = [{ id: "s1", title: "Into the cell", from: [0, -1, 1], move: "hold", seconds: 8 }];

  it("are the one tour of a look.json from before there were several, or else the one made from the motion", () => {
    expect(LookFile.parse({ format: 1, tour: { look: "caption", shots } })).toEqual({ format: 1, tours: [{ id: FIRST_TOUR, look: "caption", shots }] });
    expect(LookFile.parse({ format: 1, tour: { look: "callout" } })).toEqual({ format: 1, tours: [{ id: FIRST_TOUR, look: "callout" }] });
    expect(toursOf(LookFile.parse({ format: 1 }))).toEqual([{ id: FIRST_TOUR }]);
  });

  it("have an id each, and one with no shots yet stays apart from one made from the motion", () => {
    const tours = [{ id: "a", name: "Customer film", shots }, { id: "b", name: "Tour 2", shots: [] }, { id: "c" }];
    expect(LookFile.parse({ format: 1, tours })).toEqual({ format: 1, tours });
    for (const refused of [[], [{ id: "a" }, { id: "a", shots }]]) expect(LookFile.safeParse({ format: 1, tours: refused }).success).toBe(false);
  });

  it("hide nothing in a file from before a tour could, and keep what the whole tour and a single shot hide", () => {
    const film = (look: object) => {
      const [tour] = toursOf(LookFile.parse({ format: 1, ...look }));
      return filmHides(tour!, tour!.shots?.[0]);
    };
    for (const old of [{}, { tour: { shots } }, { tours: [{ id: "a", shots }] }]) expect(film(old)).toEqual({ hides: [], shows: [] });
    const own = [{ ...shots[0]!, hides: ["Cell/Post:1"], shows: ["Cell/Guard:1/Gate:1"] }];
    expect(film({ tours: [{ id: "a", hides: ["Cell/Guard:1"], shots: own }] })).toEqual({ hides: ["Cell/Guard:1", "Cell/Post:1"], shows: ["Cell/Guard:1/Gate:1"] });
  });
});

describe("the tours of several cycles", () => {
  const [film, reject] = [{ id: "film", name: "Film" }, { id: "bad", cycle: "c2" }];

  it("belong to one cycle each, and a cycle with none has the one made from its motion", () => {
    const look = { tours: [reject, film] };
    expect(toursOf(look)).toEqual([film]);
    expect(toursOf(look, "c2")).toEqual([reject]);
    expect(toursOf(look, "c3")).toEqual([{ id: "c3", cycle: "c3" }]);
    expect(allTours(look, ["c3", "c1", "c2"])).toEqual([{ id: "c3", cycle: "c3" }, film, reject]);
  });

  it("are kept in the lowest format that holds them, so a module with one cycle stays as it was", () => {
    expect(asLookFile({ format: 2, tours: [film] })).toEqual({ format: 1, tours: [film] });
    expect(asLookFile({ format: 2 }).format).toBe(1);
    const both = asLookFile({ format: 1, tours: [film, reject] });
    expect(both.format).toBe(2);
    expect(LookFile.parse(both)).toEqual(both);
    const many = Array.from({ length: TOURS_MAX + 1 }, (_, at) => ({ id: `t${at}`, ...(at > 0 && { cycle: "c2" }) }));
    expect(LookFile.safeParse({ format: 2, tours: many }).success).toBe(true);
    expect(LookFile.safeParse({ format: 1, tours: many }).success).toBe(false);
  });

  it("are not kept while a cycle has only the tour it starts with, as it was, nor for a cycle that is gone", () => {
    expect(keptTours([{ id: FIRST_TOUR }, { id: "c2", cycle: "c2" }], ["c1", "c2"])).toBeUndefined();
    for (const tours of [[{ id: FIRST_TOUR, shots: [] }], [{ id: FIRST_TOUR }, { id: "b" }], [{ id: "b" }]]) expect(keptTours(tours, ["c1"])).toEqual(tours);
    expect(keptTours([reject, { ...film, cycle: "c1" }], ["c1", "c2"])).toEqual([film, reject]);
    expect(keptTours([reject, film], ["c1", "c3"])).toEqual([film]);
  });
});

describe("the camera of a tour's shot", () => {
  const shot = { id: "s1", title: "Into the cell", from: [0, -1, 1], move: "hold", seconds: 8 };
  const read = (camera: unknown) => LookFile.parse({ format: 1, tours: [{ id: "film", shots: [{ ...shot, camera }] }] }).tours![0]!.shots![0]!;
  const at = (x: number) => ({ at: [x, 0, 0] });
  const pose = { position: [0, -4000, 1000], target: [0, 0, 1000] };

  it("goes from one view to another, or walks through points, and says which", () => {
    const [dolly, walk, none] = [read({ start: pose, end: pose }), read({ points: [at(0), { ...at(4000), looks: "robot" }], eye: 1600 }), read(undefined)];
    expect([dollyOf(dolly), walkOf(dolly)]).toEqual([{ start: pose, end: pose }, undefined]);
    expect([dollyOf(walk), walkOf(walk)]).toEqual([undefined, { points: [at(0), { ...at(4000), looks: "robot" }], eye: 1600 }]);
    expect([dollyOf(none), walkOf(none)]).toEqual([undefined, undefined]);
  });

  it("walks through two to twelve points, at a height a camera can be carried", () => {
    const points = (count: number) => Array.from({ length: count }, (_, n) => at(n));
    expect(walkOf(read({ points: points(12), eye: 300 }))!.points).toHaveLength(12);
    for (const camera of [{ points: points(1), eye: 1600 }, { points: points(13), eye: 1600 }, { points: points(2), eye: 100 }, { points: points(2) }]) expect(() => read(camera)).toThrow();
  });
});

describe("gradedBy", () => {
  it("draws a module nobody changed at high, with the shadow on the floor", () => {
    expect(gradedBy()).toEqual({ preset: "automatic", level: "high", floorShadow: true, ...LEVELS.high });
  });

  it("steps automatic down to standard once the picture was slow, and no other choice", () => {
    expect(gradedBy({}, true)).toMatchObject({ level: "standard", ...LEVELS.standard });
    expect(gradedBy({ preset: "ultra" }, true)).toMatchObject({ level: "ultra", ...LEVELS.ultra });
  });

  it("keeps a sharpness or shadow detail set by hand over the level's own", () => {
    expect(gradedBy({ preset: "standard", sharpness: 2 })).toMatchObject({ sharpness: 2, shadowDetail: LEVELS.standard.shadowDetail });
  });
});

describe("Quality", () => {
  it("takes any part of the settings, and refuses a size Kinemate doesn't draw", () => {
    expect(Quality.safeParse({ preset: "ultra", shadowDetail: 4096, floorShadow: false }).success).toBe(true);
    expect(Quality.safeParse({ sharpness: 3 }).success).toBe(false);
    expect(Quality.safeParse({ shadowDetail: 1000 }).success).toBe(false);
    expect(Quality.safeParse({ preset: "best" }).success).toBe(false);
  });
});

describe("backedBy", () => {
  it("shows the page's own stage until someone chooses", () => {
    expect(backedBy()).toEqual(BACKGROUND_DEFAULTS);
  });

  it("keeps a colour of your own while another backdrop shows", () => {
    expect(backedBy({ backdrop: "studio", colour: "#102030" })).toEqual({ backdrop: "studio", colour: "#102030" });
  });

  it("is saved in the look file, and a backdrop nobody made is refused", () => {
    expect(LookFile.parse({ format: 1, background: { backdrop: "studio-dark" } }).background).toEqual({ backdrop: "studio-dark" });
    expect(LookFile.safeParse({ format: 1, background: { backdrop: "neon" } }).success).toBe(false);
  });
});

describe("styledBy", () => {
  it("draws a module nobody changed shaded, also one from before there were styles", () => {
    expect(styledBy(LookFile.parse({ format: 1 }).style)).toBe("shaded");
  });

  it("is saved in the look file, and a style nobody made is refused", () => {
    expect(styledBy(LookFile.parse({ format: 1, style: { visual: "outline" } }).style)).toBe("outline");
    expect(LookFile.safeParse({ format: 1, style: { visual: "sketch" } }).success).toBe(false);
  });
});

describe("liveStyle", () => {
  it("has realistic stand in for ray traced, and leaves every other style as it is", () => {
    expect(VisualStyle.options.map(liveStyle)).toEqual(["shaded", "outline", "realistic", "realistic"]);
  });
});

describe("laidOutBy", () => {
  it("keeps the colour of the epoxy floor while the floor is concrete, and takes only a colour", () => {
    expect(laidOutBy({ epoxy: "#204060" })).toMatchObject({ floor: "concrete", epoxy: "#204060" });
    expect(laidOutBy({ floor: "epoxy" }).epoxy).toBe(FACTORY_DEFAULTS.epoxy);
    expect(Factory.safeParse({ epoxy: "green" }).success).toBe(false);
  });

  it("a side someone chose replaces only that side, and the others stay as nobody changed them", () => {
    expect(laidOutBy({ zones: { front: "dock" } }).zones).toEqual({ left: "racks", right: "racks", back: "racks", front: "dock" });
  });

  it("a factory file with a side that is not a kind of side is refused", () => {
    expect(Factory.safeParse({ zones: { left: "office" } }).success).toBe(false);
  });
});
