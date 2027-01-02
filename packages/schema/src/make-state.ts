import { z } from "zod";
import { RunEffort, RunEvent, RunModel, SessionTotal } from "./ai-run.ts";
import { Concept, ConceptIdea } from "./concept.ts";
import { MakePlan, MakePlanSoFar } from "./make.ts";

// What the Make page shows, and what stays of it in the module's make.json.

/** Something a program found wrong, or the engineer should look at: what it is about, and in words. */
export const MakeProblem = z.object({ about: z.string(), text: z.string() });
export type MakeProblem = z.infer<typeof MakeProblem>;

/** How far a part is: its block waits, Kinora writes it, it runs in the box, it is there, or it has a fault nobody could mend. */
export const PartProgress = z.object({
  state: z.enum(["waiting", "drawing", "checking", "ready", "fault"]),
  /** How often it was handed in. */
  tries: z.int().min(0),
  fault: z.string().nullable(),
  /** A mark of its shape, for the page to know a new one. */
  mark: z.string().nullable(),
  /** Its size and mass once it is there. */
  size: z.array(z.number()).nullable(),
  mass: z.number().nullable(),
  seconds: z.number(),
  tokens: z.number(),
  drawing: z.boolean(),
  /** Its drawing is there as a DWG too, opened again and the same. */
  dwg: z.boolean().optional(),
  /** Who made it: our own kit from the plan's data, or Kinora with a program of its own. */
  by: z.enum(["kit", "kinora"]).nullable(),
});
export type PartProgress = z.infer<typeof PartProgress>;

/** The kinds of bought parts that have a maker of their own to choose. */
export const SupplyKind = z.enum(["air", "profiles"]);
export type SupplyKind = z.infer<typeof SupplyKind>;
/** Nobody in particular: Kinora takes what fits best. */
export const ANY_MAKER = "auto";
/** Whose parts a machine gets, by kind. A kind that isn't in it was never chosen. */
export const Suppliers = z.partialRecord(SupplyKind, z.string().max(60));
export type Suppliers = z.infer<typeof Suppliers>;

/** How hard Kinora thinks in every step, unless the engineer picks another effort. Measured: more costs twice as much and is no better, less is worse. */
export const USUAL_EFFORT: RunEffort = "medium";

export const MakeOptions = z.object({
  /** What she runs on, and how long she thinks where it matters most. Left out, the usual ones. */
  model: RunModel.optional(),
  effort: RunEffort.optional(),
  suppliers: Suppliers.optional(),
  /** Goes on from the plan to the build by itself. */
  auto: z.boolean(),
  /** How many parts are written at the same time. */
  builders: z.int().min(1).max(3),
});
export type MakeOptions = z.infer<typeof MakeOptions>;

/** What one run of the AI took. */
export const MakeUsage = z.object({ what: z.string(), effort: z.string(), tries: z.int(), seconds: z.number(), in: z.number(), out: z.number(), cacheRead: z.number(), cacheWrite: z.number(), usd: z.number(), searched: z.object({ searches: z.int(), seconds: z.number(), letters: z.number() }).optional() });
export type MakeUsage = z.infer<typeof MakeUsage>;

/** What every talk with Kinora about a machine has, whether she makes it or changes it. */
export const MakeTalk = z.object({
  /** What goes on right now, in words, or nothing. */
  now: z.string().nullable(),
  /** She thinks, and brings nothing to see: since when, and the last thing her program said of it. */
  thinking: z.object({ since: z.string(), about: z.string().nullable() }).nullable().default(null),
  running: z.boolean(),
  options: MakeOptions,
  chat: z.array(RunEvent),
  /** What the programs found and nobody mended: "Look at this". */
  look: z.array(MakeProblem),
  sources: z.array(z.object({ title: z.string(), url: z.string() })),
  usage: z.array(MakeUsage),
  /** Seconds the work took so far, without the time it waited for the engineer. */
  seconds: z.number(),
  /** When the chat began, for its times. */
  startedAt: z.string().nullable(),
  /** The STEP revision of the module the machine was saved as. */
  revision: z.string().nullable(),
  session: z.string().nullable(),
  /** What that session took so far, because the program counts its earlier turns again each time. */
  total: SessionTotal.nullable().default(null),
  error: z.string().nullable(),
});
export type MakeTalk = z.infer<typeof MakeTalk>;

/** The three steps of a machine, each with its own yes of the engineer's: how it works, its blocks, its real parts. */
export const MAKE_STEPS = ["concept", "layout", "details"] as const;
export type MakeStep = (typeof MAKE_STEPS)[number];

/** Everything the Make page shows, and what stays in make.json. */
export const MakeState = MakeTalk.extend({
  stage: z.enum(["start", "planning", "plan", "building", "checking", "drawing", "done"]),
  /** Where the work is: how it works, its blocks, or its real parts. A machine from before there were steps is at its parts. */
  step: z.enum(MAKE_STEPS).default("details"),
  /** What was asked and how it may work, and the idea the engineer took. */
  concept: Concept.nullable().default(null),
  chosen: z.string().nullable().default(null),
  /** The layout as the engineer approved it, to go back to. */
  layout: MakePlan.nullable().default(null),
  plan: MakePlanSoFar.nullable(),
  /** Off while Kinora still hands the plan in step by step: it can't be built, and what is missing is no fault. */
  whole: z.boolean().default(true),
  /** The plan as it stood when its parts were last built. */
  built: z.boolean(),
  parts: z.record(z.string(), PartProgress),
  /** The shapes of the last change by hand are there, and its checks, drawings and files still come ("making"), or never came ("stopped"). Until then the files are those from before. */
  behind: z.enum(["making", "stopped"]).nullable().default(null),
  /** What the sizes were that the engineer changed by hand, by their names: the way back to the design as Kinora left it. */
  designed: z.record(z.string(), z.number()).default({}),
  /** The parts of the plan she works on right now, by their ids. */
  at: z.array(z.string()).default([]),
  checks: z.array(z.object({ name: z.string(), found: z.int(), left: z.int(), note: z.string(), /** Of the clashes: how far a part goes at most between two looks, in mm. */ apart: z.number().optional() })),
});
export type MakeState = z.infer<typeof MakeState>;

/**
 * How a machine came to be, to play again: each step of the plan with only what it brought, and each part as its real shape was there.
 * `at` is in seconds since the chat began, and none for what a machine from before this only tells by its files.
 */
export const MakeStory = z.object({
  /** The idea it began with. */
  idea: ConceptIdea.nullable().default(null),
  plan: z.array(z.object({ at: z.number().nullable(), line: z.string().nullable(), change: z.record(z.string(), z.unknown()), /** Left out: from before there were steps. */ step: z.enum(MAKE_STEPS).optional() })),
  parts: z.array(z.object({ at: z.number().nullable(), id: z.string() })),
});
export type MakeStory = z.infer<typeof MakeStory>;

/** The Make page's next news: what it shows from now on, a number to ask for the one after, and why the design can't be saved. */
export const MakeNews = z.object({ version: z.number(), unsaved: z.string().nullable().default(null), state: MakeState });
export type MakeNews = z.infer<typeof MakeNews>;

/** A finished part's shape for the 3D view: numbers packed in base64. */
export const MakeMeshFile = z.object({ points: z.string(), normals: z.string(), index: z.string(), edges: z.string() });
