import { mkdir, readdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { modelPath, SPEECH_MODELS, speechModelsFolder } from "@kinemate/speech";
import { expect, it, vi } from "vitest";
import { register } from "./instrumentation";
import { tempHome } from "./server/temp-home";

// The test's own process must not listen for the signals that end a helper.
vi.mock("@/server/builders", async (load) => ({ ...(await load<object>()), freeLocksOnQuit: () => {} }));
tempHome();

it("deletes what a model download left when the app was closed in the middle of it, and keeps the models that are here", async () => {
  vi.stubEnv("NEXT_RUNTIME", "nodejs");
  const [half, whole] = SPEECH_MODELS;
  for (const file of [`${modelPath(half)}.part`, modelPath(whole)]) {
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, "bytes");
  }
  await register();
  const left = (await readdir(speechModelsFolder(), { recursive: true, withFileTypes: true })).filter((entry) => entry.isFile());
  expect(left.map(({ name }) => name)).toEqual([whole.file]);
});
