import { createWorkspace, openModelFile } from "@kinemate/workspace";
import { expect, it, vi } from "vitest";
import { GET } from "@/app/api/workspaces/[id]/modules/[module]/revisions/[revision]/model/[file]/route";
import { tempHome } from "./temp-home";

vi.mock("@kinemate/workspace", async (actual) => ({ ...(await actual<object>()), openModelFile: vi.fn() }));

const home = tempHome();

/** Asks for a model whose file says when it is closed (`closed`), from a page that can leave (`leave`). */
async function askForModel() {
  const closed = vi.fn();
  const stream = new ReadableStream<Uint8Array>({ pull: (to) => to.enqueue(new Uint8Array(4)), cancel: closed });
  vi.mocked(openModelFile).mockResolvedValue({ stream, bytes: 4, madeAt: null });
  const { id } = await createWorkspace(home(), "Line");
  const page = new AbortController();
  const answer = () => GET(new Request("http://127.0.0.1:3000/api/x", { headers: { host: "127.0.0.1:3000" }, signal: page.signal }), { params: Promise.resolve({ id, module: "infeed", revision: "rev01", file: "model.glb" }) });
  return { closed, answer, leave: () => page.abort() };
}

it("closes the model's file when the page left before it read any of it", async () => {
  const { closed, answer, leave } = await askForModel();
  expect((await answer()).status).toBe(200);
  expect(closed).not.toHaveBeenCalled();
  leave();
  expect(closed).toHaveBeenCalledOnce();
});

it("closes it too when the page was gone before the file was open", async () => {
  const { closed, answer, leave } = await askForModel();
  leave();
  await answer();
  expect(closed).toHaveBeenCalledOnce();
});
