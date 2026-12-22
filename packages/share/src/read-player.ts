import { readFile } from "node:fs/promises";
import path from "node:path";
import { litBy, type Playback, type Scene } from "@kinemate/schema";
import type { Player } from "./page.ts";

/** The photo of each room that lights a machine, as `apps/web/share-player` names it. The studio has none: it is built from code. */
const PHOTOS: Record<Exclude<Scene, "studio">, string> = { workshop: "workshop", warehouse: "warehouse", lab: "lab", hall: "hall", "photo-studio": "studio" };

/** The player `apps/web/share-player` built into `folder`, with the photo of the room `playback` is lit by. */
export async function readPlayer(folder: string, { light }: Pick<Playback, "light">): Promise<Player> {
  const { scene } = litBy(light);
  const read = (...file: string[]) => readFile(path.join(folder, ...file), "utf8");
  const [script, style, room] = await Promise.all([read("player.js"), read("player.css"), scene === "studio" ? undefined : read("rooms", PHOTOS[scene])]);
  return { script, style, ...(room !== undefined && { room }) };
}
