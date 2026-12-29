import path from "node:path";
import { isFile } from "@kinemate/programs";
import { type Said, say } from "@kinemate/words";
import { KinemateError } from "@kinemate/workspace";

/**
 * A program a job runs isn't there: the worker before `uv sync`, which leaves no Python environment
 * in the Kinemate folder, or the pack program. The desktop app has no
 * `uv sync`: there the way back is a new installation.
 */
export class WorkerMissingError extends KinemateError {
  constructor(said: Said = say(process.env.KINEMATE_PYTHON ? "jobs.incomplete" : "jobs.workerMissing")) {
    super("WORKER_MISSING", said);
  }
}

/** How to start the worker: a program, and the arguments that come before the job folder. */
export type WorkerProgram = { program: string; args: string[] };

/**
 * The worker of this Kinemate: the Python of the uv environment in the Kinemate folder, run as
 * `python -m kinemate_worker`. Python is started directly, not through `uv run`, so stopping it
 * never leaves a Python behind. Tests set KINEMATE_WORKER to a stand-in program instead. Fails with
 * `WorkerMissingError` before `uv sync`.
 */
export async function findWorker(): Promise<WorkerProgram> {
  if (process.env.KINEMATE_WORKER) return { program: process.env.KINEMATE_WORKER, args: [] };
  return { program: await findPython(), args: ["-m", "kinemate_worker"] };
}

/**
 * The Python of the uv environment in the Kinemate folder, which runs the worker and the AI's tool
 * box (`python -m kinemate_toolbox`). The desktop app brings its own Python and names it in
 * KINEMATE_PYTHON. Fails with `WorkerMissingError` before `uv sync`.
 */
export async function findPython(): Promise<string> {
  if (process.env.KINEMATE_PYTHON) return process.env.KINEMATE_PYTHON;
  const folder = await kinemateFolder(process.cwd());
  const python = folder && (process.platform === "win32" ? path.join(folder, ".venv", "Scripts", "python.exe") : path.join(folder, ".venv", "bin", "python"));
  if (!python || !(await isFile(python))) throw new WorkerMissingError();
  return python;
}

/**
 * The pack program, which turns the worker's raw GLB into the files the browser opens. It is
 * TypeScript that Node runs as it is, with the Node that runs this helper. The desktop app brings it
 * as one bundled file and names it in KINEMATE_PACKER. Fails with `WorkerMissingError` when the
 * Kinemate folder doesn't hold it.
 */
export async function findPacker(): Promise<WorkerProgram> {
  if (process.env.KINEMATE_PACKER) return { program: process.execPath, args: [process.env.KINEMATE_PACKER] };
  const folder = await kinemateFolder(process.cwd());
  const main = folder && path.join(folder, "packages", "geometry", "src", "pack", "main.ts");
  if (!main || !(await isFile(main))) throw new WorkerMissingError(say("jobs.incomplete"));
  return { program: process.execPath, args: [main] };
}

/** The Kinemate folder that holds `from`: the first one up that holds the worker's code. */
async function kinemateFolder(from: string): Promise<string | undefined> {
  for (let folder = path.resolve(from); ; folder = path.dirname(folder)) {
    if (await isFile(path.join(folder, "apps", "worker", "pyproject.toml"))) return folder;
    if (path.dirname(folder) === folder) return undefined;
  }
}
