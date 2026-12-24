import path from "node:path";
import { z } from "zod";
import { ApprovedAsk, Proposal, ToolboxAnswer, ToolboxChange, ToolboxQuestion, ToolboxRequest } from "./ai-run.ts";
import { JobFile, ModelFile, PartsFile, TreeFile } from "./cache.ts";
import { CameraLine, SuggestedTour, SuggestedViews } from "./look.ts";
import { MotionFile } from "./motion.ts";
import { PiecesFile, WorkerMessage, WorkerRequest } from "./worker.ts";

/** The shapes Python reads or writes. Each gets a JSON Schema copy in json/<name>.schema.json. */
const SHARED = { TreeFile, PartsFile, ModelFile, JobFile, WorkerRequest, WorkerMessage, PiecesFile, ToolboxRequest, ToolboxQuestion, ApprovedAsk, ToolboxAnswer, ToolboxChange, Proposal, MotionFile, SuggestedViews, SuggestedTour, CameraLine };

/** Where the copies live. They are made from the Zod shapes, never edited by hand. */
export const JSON_FOLDER = path.join(import.meta.dirname, "..", "json");

/** Each JSON Schema copy, as the text its file must hold, by file name. */
export function jsonSchemaFiles(): Record<string, string> {
  return Object.fromEntries(
    Object.entries(SHARED).map(([name, shape]) => {
      const schema = z.toJSONSchema(shape, { target: "draft-2020-12", io: "output" });
      return [`${name}.schema.json`, `${JSON.stringify({ title: name, ...schema }, null, 2)}\n`];
    }),
  );
}
