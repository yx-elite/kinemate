/** Where each screen lives. Module ids can hold letters such as "ü", so they are encoded. */
export const workspaceHref = (id: string) => `/workspaces/${id}`;
export const moduleHref = (workspaceId: string, moduleId: string) => `${workspaceHref(workspaceId)}/modules/${encodeURIComponent(moduleId)}`;
