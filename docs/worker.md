# The geometry worker

For contributors. How the web app runs the Python geometry worker, how they talk, and how to add a
step. What processing does for people is in [geometry.md](geometry.md).

## Why a separate program

The worker reads STEP files with OpenCascade. A big file can use many gigabytes of memory and run
for minutes, and OpenCascade can crash. So the worker never runs inside the web app:

- **One new program per job.** When a job ends, the program ends, and all its memory goes back to
  the computer at once. A crash loses one job, never the page.
- **No shell.** The helper starts Python directly, with `windowsHide`, like it starts Claude Code.
- **Stopped with its children.** Cancel ends the worker and every program it started, on macOS
  and Windows (`stopProgram` in `packages/programs`).

## How the helper starts it

1. The helper makes a job folder on this computer's own disk, in the local cache's `jobs` folder
   (see [Local copies](workspace-files.md#local-copies-of-step-files)), and writes `request.json`
   into it: the job, and full paths to the files it needs. Paths never travel as command
   arguments, so long Windows paths and spaces are never a problem.
2. It runs the Python of the uv environment, `.venv/bin/python` on macOS or
   `.venv\Scripts\python.exe` on Windows, as `python -m kinemate_worker <job folder>`.
3. It sets `PYTHONUTF8=1`, so part names such as "Förderband" or "输送带" travel the same on
   both systems.
4. It reads the worker's standard output line by line. Standard error goes straight into
   `worker.log` in the job folder.
5. When the job is done, the helper reads the worker's result, checks it against its shape, and
   saves it into the workspace cache in one rename. Then it deletes the job folder.

The job folder never sits in the workspace. Teammates can write there, so they could change the
request before the worker reads it, or plant a link where the worker writes. `worker.log` also
shows paths on your computer. A job folder that a crash left behind is deleted when the helper
starts again.

The worker checks `request.json` against `WorkerRequest` before it does anything. A request that
doesn't fit is a helper bug: the worker ends without `done`, and the reason is in `worker.log`.

A missing `.venv` means the worker isn't installed. The screens then say to run `uv sync` in the
Kinemate folder.

## How they talk

The shapes live once, in `packages/schema/src/worker.ts`. Python checks its files and messages
against JSON Schema copies of them in `packages/schema/json/`. Make the copies again after
changing a shape, with `pnpm --filter @kinemate/schema json`. A test fails when they are out of
date.

**request.json** (`WorkerRequest`):

| Job | What it does |
|---|---|
| `hello` | Answers `done` at once. For testing the plumbing. |
| `scan` | Reads the parts tree from the STEP text, without OpenCascade, and writes `tree.json` to `out`. Fails with `NOT_STEP` for a file that isn't STEP. |

**Messages** (`WorkerMessage`), one JSON object per line on standard output:

| Message | When |
|---|---|
| `{"type": "step", "step": "scan"}` | A new step starts. `estimateSeconds` is set for a step that can't count. |
| `{"type": "count", "done": 412, "total": 991}` | Real progress inside a step. |
| `{"type": "done", "peakMemory": 88342528}` | The job finished. `peakMemory` is the worker's highest memory use, in bytes. |
| `{"type": "error", "code": "NOT_STEP", "message": ...}` | The job failed for a reason the worker knows. |

A worker that ends without `done` or `error` crashed. A line that isn't a `WorkerMessage` is a
worker bug: the helper logs it and the job fails.

Nothing else may reach standard output. OpenCascade prints from C++ straight to it, so the worker
moves everything else to standard error first (`keep_output_for_messages` in `messages.py`).

**Peak memory** is measured the honest way for each system (`peak_memory.py`). On macOS it is the
lifetime peak footprint, the number `/usr/bin/time -l` and Activity Monitor show. The usual
resident size undercounts it, because macOS compresses memory. On Windows it is the peak memory the
system set aside for the program.

## Run it by hand

```sh
mkdir job
echo '{"format": 1, "job": "hello"}' > job/request.json
uv run python -m kinemate_worker job
```

It prints `{"type":"done","peakMemory":...}`.

## Where the code lives

| File | What it does |
|---|---|
| `__main__.py` | Reads `request.json`, checks it, and runs the job. |
| `messages.py` | `say()` sends one message. `JobError` ends a job with a known reason. |
| `shapes.py` | `shape_problem()` checks data against the JSON Schema copies of the shared shapes. |
| `peak_memory.py` | The worker's own peak memory. |
| `step_doc.py` | `read_step()`: the one place that opens a STEP file with OpenCascade. `walk()` goes through its parts tree. A test fails if any other file uses OpenCascade's STEP reader. |
| `tree_paths.py` | The one rule for a part's path in the tree. |
| `scan.py` | The `scan` job: the parts tree from the STEP text, named exactly as OpenCascade names it. |
| `step_parts.py`, `find_module.py` | `kinemate-find-module`: finds a module inside a line by its part shapes. |

## Add a job or a step

1. Add its request to `WorkerRequest` in `packages/schema/src/worker.ts`, and a new `Step` if it
   shows on the processing card.
2. Run `pnpm --filter @kinemate/schema json`.
3. Write the job as a function that takes the request, and add it to `JOBS` in `__main__.py`.
   Send a `step` message when a step starts and `count` messages where you can count.
4. Raise `JobError` for failures people can act on. Let anything else crash: the helper keeps the
   log for **Details**.
5. Test it with `run_worker` in `apps/worker/tests/worker_runs.py`, and check what it writes with
   `check_shape`.

## Tests

`uv run pytest apps/worker` runs the worker tests. They build the test machines from
`packages/test-machines`, so no customer file is ever needed.

The tests in `packages/geometry`, and the second helper in the browser tests, point
`KINEMATE_WORKER` at a stand-in worker,
`packages/geometry/test/stand-in-worker/stand-in-worker.mjs`, which can finish, fail, crash or hang
on purpose. A `stand-in: <mode>` comment in the STEP file, or a `stand-in-mode` file in the job
folder, picks what it does. The first helper in the browser tests runs the real worker.
