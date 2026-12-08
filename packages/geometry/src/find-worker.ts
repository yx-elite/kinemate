import path from "node:path";
import { isFile } from "@kinemate/programs";
import { KinemateError } from "@kinemate/workspace";

/** The worker isn't installed: there is no Python environment in the Kinemate folder. */
export class WorkerMissingError extends KinemateError {
  constructor() {
    super("WORKER_MISSING", "Kinemate's geometry worker isn't installed. Run `uv sync` in the Kinemate folder.");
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
  const folder = await kinemateFolder(process.cwd());
  const python = folder && (process.platform === "win32" ? path.join(folder, ".venv", "Scripts", "python.exe") : path.join(folder, ".venv", "bin", "python"));
  if (!python || !(await isFile(python))) throw new WorkerMissingError();
  return { program: python, args: ["-m", "kinemate_worker"] };
}

/**
 * The pack program, which turns the worker's raw GLB into the files the browser opens. It is
 * TypeScript that Node runs as it is, with the Node that runs this helper.
 */
export async function findPacker(): Promise<WorkerProgram> {
  const folder = await kinemateFolder(process.cwd());
  if (!folder) throw new WorkerMissingError();
  return { program: process.execPath, args: [path.join(folder, "packages", "geometry", "src", "pack", "main.ts")] };
}

/** The Kinemate folder that holds `from`: the first one up that holds the worker's code. */
async function kinemateFolder(from: string): Promise<string | undefined> {
  for (let folder = path.resolve(from); ; folder = path.dirname(folder)) {
    if (await isFile(path.join(folder, "apps", "worker", "pyproject.toml"))) return folder;
    if (path.dirname(folder) === folder) return undefined;
  }
}
