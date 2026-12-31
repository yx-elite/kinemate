import { ArrowChoices, Background, Light, Materials, Quality, SavedViews, Style, Tours } from "@kinemate/schema";
import { NOTHING_CHOSEN, readLook, unlessNewer } from "@kinemate/workspace";
import { z } from "zod";
import { keptTours } from "@/lib/tours";
import { helperRuns } from "@/server/ai-runs";
import { helperBuilders } from "@/server/builders";
import { builderChangeRoute, moduleListRoute } from "@/server/module-ref";

/** What the builder chose for how the module shows, for a picture of it on another page. Everyone sees it. The usual look when only a newer Kinemate can read it. */
export const GET = moduleListRoute((root, moduleId) => unlessNewer(readLook(root, moduleId), NOTHING_CHOSEN));

/** A choice the request may send, or take back with null. */
const chosen = <T extends z.ZodType>(shape: T) => shape.nullable().optional();

/**
 * Saves what the builder chose for how the module shows, for the window that builds: the light,
 * the quality, the background, the visual style, the materials, the saved views, the arrow choices, the tours, or
 * several. Null takes a choice back. What the request leaves out stays as it is. `on` is the module's last switch when
 * the page read it (`switchMark`): a save made before a restore or an update is refused after it. A run of
 * Kinora's going on there gets the camera line of a changed tour.
 */
export const POST = builderChangeRoute(
  { on: z.string().optional(), light: chosen(Light), quality: chosen(Quality), background: chosen(Background), style: chosen(Style), materials: chosen(Materials), views: chosen(SavedViews), arrows: chosen(ArrowChoices), tours: chosen(Tours) },
  async (module, window, { on, tours, ...others }) => {
    const change = { ...others, tours: tours && (keptTours(tours) ?? null) };
    const saved = await helperBuilders().changeLook(module, window, (look) => ({
      ...look,
      ...Object.fromEntries(Object.entries(change).flatMap(([name, value]) => (value === undefined ? [] : [[name, value ?? undefined]]))),
    }), on);
    if (tours !== undefined) await helperRuns().workChanged(module);
    return saved;
  },
);
