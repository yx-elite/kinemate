import { Background, Light, Materials, Quality, SavedViews } from "@kinemate/schema";
import { helperBuilders } from "@/server/builders";
import { builderChangeRoute } from "@/server/module-ref";

/**
 * Saves what the builder chose for how the module shows, for the window that builds: the light,
 * the quality, the background, the materials, the saved views, or several. Null takes a choice back. What the request leaves out stays as it is.
 */
export const POST = builderChangeRoute(
  { light: Light.nullable().optional(), quality: Quality.nullable().optional(), background: Background.nullable().optional(), materials: Materials.nullable().optional(), views: SavedViews.nullable().optional() },
  (module, window, { light, quality, background, materials, views }) =>
    helperBuilders().changeLook(module, window, (look) => ({
      ...look,
      ...(light !== undefined && { light: light ?? undefined }),
      ...(quality !== undefined && { quality: quality ?? undefined }),
      ...(background !== undefined && { background: background ?? undefined }),
      ...(materials !== undefined && { materials: materials ?? undefined }),
      ...(views !== undefined && { views: views ?? undefined }),
    })),
);
