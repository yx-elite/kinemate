import { mkdir, rm } from "node:fs/promises";
import { expect } from "@playwright/test";

/** Sends a change to a helper the way its own screens do. */
export const post = (helper: string, route: string, data: object) =>
  fetch(`${helper}/api/${route}`, { method: "POST", headers: { origin: helper, "content-type": "application/json" }, body: JSON.stringify(data) });

/** `post`, then checks it worked and returns the answer. */
export async function ask(helper: string, route: string, data: object) {
  const response = await post(helper, route, data);
  const body = await response.json();
  expect(response.ok, JSON.stringify(body)).toBe(true);
  return body;
}

/** A new workspace "Line" in an empty `parent`, with one module, Infeed. */
export async function makeLine(helper: string, parent: string): Promise<{ id: string; path: string }> {
  await rm(parent, { recursive: true, force: true });
  await mkdir(parent, { recursive: true });
  const workspace = await ask(helper, "workspaces", { parent, name: "Line" });
  await ask(helper, `workspaces/${workspace.id}/modules`, { name: "Infeed" });
  return workspace;
}
