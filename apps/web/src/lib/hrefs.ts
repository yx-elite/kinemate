/** Where each screen lives. Module ids can hold letters such as "ü", so they are encoded. */
export const workspaceHref = (id: string) => `/workspaces/${id}`;
export const moduleHref = (workspaceId: string, moduleId: string) => `${workspaceHref(workspaceId)}/modules/${encodeURIComponent(moduleId)}`;

/** The helper route for one module, for `api`, such as "workspaces/<id>/modules/infeed/lock". */
export const moduleApi = (workspaceId: string, moduleId: string, route: "lock" | "look" | "placement" | "motion" | "revisions" | "versions" | "jobs" | "proposals" | "ai/runs" | "ai/runs/current" | `ai/runs/${string}` | "ai/chats" | `ai/chats/${string}` | `revisions/${string}/${"tree" | "model" | "fasteners" | "model/model.glb" | "model/model-far.glb"}`) => `${moduleHref(workspaceId, moduleId).slice(1)}/${route}`;
/** The Model page, which shows the revision the module is on, or `revision` when you name one. */
export const modelHref = (workspaceId: string, moduleId: string, revision?: string) => `${moduleHref(workspaceId, moduleId)}/model${revision ? `?revision=${revision}` : ""}`;
/** The Look page: the same stage as the Model page, with the look settings beside it, of `revision` when you name one. */
export const lookHref = (workspaceId: string, moduleId: string, revision?: string) => `${moduleHref(workspaceId, moduleId)}/model?view=look${revision ? `&revision=${revision}` : ""}`;
/** The Motion page: the same stage, with the chat that finds what moves beside it. */
export const motionHref = (workspaceId: string, moduleId: string) => `${moduleHref(workspaceId, moduleId)}/model?view=motion`;
