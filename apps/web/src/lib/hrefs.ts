import type { ModulePage } from "@/components/app-shell/nav";

/** Where each screen lives. Module ids can hold letters such as "ü", so they are encoded. */
export const workspaceHref = (id: string) => `/workspaces/${id}`;
export const moduleHref = (workspaceId: string, moduleId: string) => `${workspaceHref(workspaceId)}/modules/${encodeURIComponent(moduleId)}`;

/** The helper route for one module, for `api`, such as "workspaces/<id>/modules/infeed/lock". */
export const moduleApi = (workspaceId: string, moduleId: string, route: "lock" | "changed" | "make" | `make/${string}` | "change" | `change/${string}` | "look" | "placement" | "motion" | "cycles" | "revisions" | "versions" | "jobs" | "proposals" | "share" | "share/preview" | "share/size" | "share/page" | "share/video" | "ai/looked" | "ai/runs" | "ai/runs/current" | `ai/runs/${string}` | "ai/chats" | `ai/chats/${string}` | `versions/${string}` | "history" | `revisions/${string}/${"tree" | "model" | "fasteners" | "model/model.glb" | "model/model-far.glb" | "compare" | "update" | "update/preview" | "update/ask"}`) => `${moduleHref(workspaceId, moduleId).slice(1)}/${route}`;
/** The Model page, which shows the revision the module is on, or `revision` when you name one. */
export const modelHref = (workspaceId: string, moduleId: string, revision?: string) => `${moduleHref(workspaceId, moduleId)}/model${revision ? `?revision=${revision}` : ""}`;
/** The Look page: the same stage as the Model page, with the look settings beside it, of `revision` when you name one. */
export const lookHref = (workspaceId: string, moduleId: string, revision?: string) => `${moduleHref(workspaceId, moduleId)}/model?view=look${revision ? `&revision=${revision}` : ""}`;
/** The compare page: the STEP file the module is on beside a newer one that waits, and the way to update to it. With two `files`, those two beside each other, only to look at. */
export const compareHref = (workspaceId: string, moduleId: string, files?: { from: string; to: string }) => `${moduleHref(workspaceId, moduleId)}/compare${files ? `?from=${files.from}&to=${files.to}` : ""}`;
/** The compare page with two STEP files, whichever was named first: the older one stands at the left. */
export const compareFilesHref = (workspaceId: string, moduleId: string, one: string, other: string) => {
  const [from, to] = [one, other].sort((a, b) => a.localeCompare(b, undefined, { numeric: true })) as [string, string];
  return compareHref(workspaceId, moduleId, { from, to });
};
/** A new design, before its module: Kinora makes the machine from words. Without a workspace it goes to the one used last. */
export const designHref = (workspaceId?: string, name = "") => `/design${workspaceId ? `?${new URLSearchParams({ in: workspaceId, ...(name && { name }) })}` : ""}`;
/** The Make page: Kinora makes the machine from words. */
export const makeHref = (workspaceId: string, moduleId: string) => `${moduleHref(workspaceId, moduleId)}/make`;
/** The Change page: Kinora changes the machine of this module to fit something new. */
export const changeHref = (workspaceId: string, moduleId: string) => `${moduleHref(workspaceId, moduleId)}/change`;
/** The Versions page: every saved version of the module, to view or to bring back. */
export const versionsHref = (workspaceId: string, moduleId: string) => `${moduleHref(workspaceId, moduleId)}/versions`;
/** What the 3D stage shows in place of the module as it is now: a saved version, or one of its STEP files. Empty for the module as it is now. */
export type Viewing = { version?: string; revision?: string };
/** What the stage shows: the saved version `version`, or else the STEP file `revision` when it isn't the one the module is on (`on`). Empty for the module as it is now. */
export const viewingOf = (version: string | undefined, revision: string | null, on: string | null): Viewing => (version ? { version } : revision !== null && revision !== on ? { revision } : {});
/** `href`, a page of the 3D stage, showing a saved version or a STEP file instead of the module as it is now. The same address for the module as it is now. */
export const viewingHref = (href: string, { version, revision }: Viewing = {}) => (version || revision ? `${href}${href.includes("?") ? "&" : "?"}${version ? `version=${version}` : `revision=${revision}`}` : href);
/** The Motion page: the same stage, with the chat that finds what moves beside it. It opens the main cycle, or `cycle`. */
export const motionHref = (workspaceId: string, moduleId: string, cycle?: string) => `${moduleHref(workspaceId, moduleId)}/model?view=motion${cycle ? `&cycle=${cycle}` : ""}`;

const PAGE_HREFS: Record<ModulePage, (workspaceId: string, moduleId: string) => string> = { overview: moduleHref, model: modelHref, look: lookHref, motion: motionHref, versions: versionsHref };

/** The pages that are the 3D stage. */
export const STAGE_PAGES: readonly ModulePage[] = ["model", "look", "motion"];

/**
 * Where each module page lives. While the stage shows a saved version or another STEP file
 * (`viewing`), its pages keep showing it, so Model, Look and Motion are all that one. The other
 * pages are always the module as it is now.
 */
export const modulePageHref = (page: ModulePage, workspaceId: string, moduleId: string, viewing?: Viewing) => viewingHref(PAGE_HREFS[page](workspaceId, moduleId), STAGE_PAGES.includes(page) ? viewing : undefined);

/** The page a module's address shows, such as its Motion page. */
export function modulePageOf(href: string): ModulePage {
  const { pathname, searchParams } = new URL(href, "http://localhost");
  const page = pathname.split("/")[5];
  const view = searchParams.get("view");
  return page === "versions" ? "versions" : page !== "model" ? "overview" : view === "look" || view === "motion" ? view : "model";
}
