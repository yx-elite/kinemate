/** The ways a workspace shows its modules, as the cookie names them. */
const MODULE_VIEWS = ["grid", "showroom", "list"] as const;
export type ModuleView = (typeof MODULE_VIEWS)[number];

/** The view you left it in, or the grid. */
export const moduleViewOf = (kept: string | undefined): ModuleView => MODULE_VIEWS.find((view) => view === kept) ?? "grid";
