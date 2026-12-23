import { ArrowChoices, Background, Light, Materials, Quality, SavedViews, Tour } from "@kinemate/schema";
import { readLook } from "@kinemate/workspace";
import type { z } from "zod";
import { helperBuilders } from "@/server/builders";
import { builderChangeRoute, moduleListRoute } from "@/server/module-ref";

/** What the builder chose for how the module shows, for a picture of it on another page. Everyone sees it. */
export const GET = moduleListRoute(readLook);

/** A choice the request may send, or take back with null. */
const chosen = <T extends z.ZodType>(shape: T) => shape.nullable().optional();

/**
 * Saves what the builder chose for how the module shows, for the window that builds: the light,
 * the quality, the background, the materials, the saved views, the arrow choices, the tour, or several. Null
 * takes a choice back. What the request leaves out stays as it is.
 */
export const POST = builderChangeRoute(
  { light: chosen(Light), quality: chosen(Quality), background: chosen(Background), materials: chosen(Materials), views: chosen(SavedViews), arrows: chosen(ArrowChoices), tour: chosen(Tour) },
  (module, window, change) =>
    helperBuilders().changeLook(module, window, (look) => ({
      ...look,
      ...Object.fromEntries(Object.entries(change).flatMap(([name, value]) => (value === undefined ? [] : [[name, value ?? undefined]]))),
    })),
);
