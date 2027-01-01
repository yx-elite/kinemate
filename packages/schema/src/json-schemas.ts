import path from "node:path";
import { z } from "zod";
import { ApprovedAsk, Proposal, ToolboxAnswer, ToolboxChange, ToolboxMessage, ToolboxReceipt, ToolboxRequest } from "./ai-run.ts";
import { PartsFile, TreeFile } from "./cache.ts";
import { SavedMotion } from "./cycles.ts";
import { CameraLine, SuggestedTour, SuggestedViews } from "./look.ts";
import { PiecesFile, WorkerMessage, WorkerRequest } from "./worker.ts";

/** The shapes Python checks files and messages against. Each gets a JSON Schema copy in json/<name>.schema.json. */
const SHARED = { TreeFile, PartsFile, WorkerRequest, WorkerMessage, PiecesFile, ToolboxRequest, ApprovedAsk, ToolboxAnswer, ToolboxChange, ToolboxMessage, ToolboxReceipt, Proposal, SavedMotion, SuggestedViews, SuggestedTour, CameraLine };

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
