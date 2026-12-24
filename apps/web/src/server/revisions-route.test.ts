import { Readable } from "node:stream";
import { addModule, createWorkspace, importStep, showRevision, takeLock } from "@kinemate/workspace";
import { expect, it } from "vitest";
import { GET as revisions } from "@/app/api/workspaces/[id]/modules/[module]/revisions/route";
import { tempHome } from "./temp-home";

const home = tempHome();

it("says which STEP file the module is on: the newest, or the one a restore brought back", async () => {
  const workspace = await createWorkspace(home(), "Line");
  const infeed = await addModule(workspace.path, "Infeed");
  const held = await takeLock(workspace.path, infeed.id);
  for (const name of ["a", "b"]) await importStep(held, { name: `${name}.step`, body: Readable.from([Buffer.from(`ISO-10303-21;\r\nHEADER;\r\n/* ${name} */\r\nENDSEC;\r\nEND-ISO-10303-21;\r\n`)]) });
  const on = async () => {
    const answer = await revisions(new Request("http://127.0.0.1:3000/api/x", { headers: { host: "127.0.0.1:3000" } }), { params: Promise.resolve({ id: workspace.id, module: infeed.id }) });
    return (await answer.json()).map(({ id, current }: { id: string; current: boolean }) => [id, current]);
  };
  expect(await on()).toEqual([["rev02", true], ["rev01", false]]);
  await showRevision(held, "rev01");
  expect(await on()).toEqual([["rev02", false], ["rev01", true]]);
});
