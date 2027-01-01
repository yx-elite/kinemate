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
   (see [Local copies](workspace-files.md#local-copies)), and writes `request.json`
   into it: the job, and full paths to the files it needs. Paths never travel as command
   arguments, so long Windows paths and spaces are never a problem. `step` is always this
   computer's own copy of the STEP file. A file this computer didn't import is copied from the
   workspace first, and checked against its revision's SHA-256 (`localStep` in
   `packages/workspace`).
2. It runs the Python of the uv environment, `.venv/bin/python` on macOS or
   `.venv\Scripts\python.exe` on Windows, as `python -m kinemate_worker <job folder>`.
   The desktop app names its own Python in `KINEMATE_PYTHON`.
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
| `scan` | Reads the parts tree from the STEP text, without OpenCascade, and writes `tree.json` to `out`. Fails with `NOT_STEP` for a file that isn't STEP, and `NO_PARTS` for one that lists no parts. |
| `process` | Reads the STEP with OpenCascade and writes `parts.json` and `raw.glb` into the folder `out`. Its steps are `read`, `shapes`, `triangles`, `parts` and `model`. `reopen` is the fast reopen copy: when that file is there, the worker opens it instead of the STEP and skips `shapes`; when it isn't, or can't be opened, the worker reads the STEP and saves it there. `parts`, given only for a piece, keeps just the parts it names and gives each its path in the whole file. Fails with `NOT_STEP`, `READ_FAILED` when OpenCascade can't read the file, or `NO_SOLIDS` when no part has a solid shape. A piece with no solid part doesn't fail: it writes `parts.json` with its parts under `skipped`, and no `raw.glb`. |
| `cut` | For a file too big to read whole (see [geometry.md](geometry.md#piece-by-piece)). Cuts the STEP into pieces that each hold at most `most` bytes, writes each cut-out into the folder `pieces`, and the list of pieces with the whole file's parts tree (`PiecesFile`) to `out`. Its step is `cut`, with a count per piece. Fails with `TOO_BIG` when one part alone is too big, and like `scan` with `NOT_STEP` or `NO_PARTS`. |
| `pack` | Not a Python job: the pack program in Node does it (see below). Packs the raw GLBs in `raws`, one per piece or just one, into `model.glb` and `model-far.glb` in the folder `out`. |

**Messages** (`WorkerMessage`), one JSON object per line on standard output:

| Message | When |
|---|---|
| `{"type": "step", "step": "read"}` | A new step starts. `"reopen": true` on `read` says it opens the fast reopen copy, not the STEP text. |
| `{"type": "count", "done": 412, "total": 991}` | Real progress inside a step. |
| `{"type": "done", "peakMemory": 88342528}` | The job finished. `peakMemory` is the worker's highest memory use, in bytes. |
| `{"type": "error", "code": "TOO_BIG", "part": "Frame"}` | The job failed for a reason the worker knows. `part` names the part it is about, only for `TOO_BIG`. The helper writes the sentence, in the person's language. |

The worker never estimates time. For a step that can't count, such as `read` and `shapes`, which
are each one long OpenCascade call, the helper estimates it from the file size
(`packages/geometry/src/estimate.ts`). Send `count` messages from any step that loops in Python,
at most a few times a second.

A worker that ends without `done` or `error` crashed. When a `process` job crashed with its reopen
copy there, the helper deletes the copy, in case a damaged copy was the cause, and runs the worker
once more, which reads the STEP. A line that isn't a `WorkerMessage` is a worker bug: the helper
logs it and the job fails.

Nothing else may reach standard output. OpenCascade prints from C++ straight to it, so the worker
moves everything else to standard error first (`keep_output_for_messages` in `messages.py`).

**Peak memory** is measured the honest way for each system (`peak_memory.py`). On macOS it is the
lifetime peak footprint, the number `/usr/bin/time -l` and Activity Monitor show. The usual
resident size undercounts it, because macOS compresses memory. On Windows it is the peak memory the
system set aside for the program.

A STEP file may have a byte order mark or blank lines before its header: the import and the worker have the same
rule for it (`copyChecked` and `check_step`). OpenCascade can't read the mark, so `read_step` gives it a copy without.

A disk with no room left ends any job, also the pack program's, with `DISK_FULL`. OpenCascade doesn't say why it
couldn't write, so after such a failure the worker tries the disk itself.

## The pack program

The last part of processing runs in Node, because the tools that compress glTF files
(glTF-Transform and meshoptimizer) are JavaScript. After the worker ends, the helper starts
`packages/geometry/src/pack/main.ts` with the same Node that runs the helper, in the same job
folder, through the same `runJob`. It reads a `pack` request, says the steps `model` and `far`,
writes `packed.json` with its counts, and ends with `done`. It runs as its own program so the
helper never stalls while it works. Its peak memory is the resident peak, because Node can't read
the macOS footprint; it uses far less than the worker.

The raw GLB must hold everything it draws. One that points at other files, which the worker never
writes, is refused, so no other file on this computer can end up in the model.

What it does, in this order (the order the feasibility test found safe):

1. Turns the worker's tree into a flat list of drawn copies, each with the path of the part it
   belongs to (`extras.part` on the nearest node above it). Nodes with no part, such as surfaces
   with no volume, are left out. STEP colours become plain paint: the worker's file leaves them
   fully metal, glTF's default.
2. Stores identical meshes once (`dedup`).
3. For a file read piece by piece, does steps 1 and 2 for each piece's raw GLB and joins them into
   one, one piece at a time, so only one piece is loaded besides the join so far. Meshes the
   pieces share are stored once again after each join.
4. Compresses (`meshopt`, with quantized positions).
5. Shares repeated parts: every copy of one mesh is drawn by one node with
   `EXT_mesh_gpu_instancing`. Kinemate does this itself, because glTF-Transform's `instance`
   drops each copy's name (checked with 4.5.1: one unnamed node is left). The node's
   `extras.paths` lists the path of each copy, in the order of its instances. A mirrored copy
   stays on its own node, because three.js would draw a shared mirrored copy inside out.
6. Makes `model-far.glb` the same way from a simplified copy: each mesh stays within 3 mm of
   the real model, and never loses more than a tenth of its size, so small parts never vanish.

`@kinemate/geometry/read-model` reads a packed file back, for tests: every drawn copy with its
path, where it sits and the mesh it draws.

## Run it by hand

```sh
mkdir job
echo '{"format": 1, "job": "hello"}' > job/request.json
uv run python -m kinemate_worker job
```

It prints `{"type":"done","peakMemory":...}`. For a real job, write the full path of a STEP file
into `step`, such as:

```json
{"format": 1, "job": "process", "step": "/full/path/model.step", "out": "/full/path/job",
 "sha256": "0000000000000000000000000000000000000000000000000000000000000000", "recipe": 1,
 "reopen": "/full/path/reopen-r2.xbf"}
```

## Where the code lives

| File | What it does |
|---|---|
| `__main__.py` | Reads `request.json`, checks it, and runs the job. It loads a job's code only when that job runs, so `scan` never waits for OpenCascade to load. |
| `messages.py` | `say()` sends one message. `JobError` ends a job with a known reason. |
| `shapes.py` | `shape_problem()` checks data against the JSON Schema copies of the shared shapes. |
| `peak_memory.py` | The worker's own peak memory. |
| `step_doc.py` | `read_step()`: the one place that opens a STEP file with OpenCascade. It says when each of its two long calls starts. `save_copy()` and `open_copy()` save and open the fast reopen copy, in OpenCascade's binary format (`BinXCAF`). `walk()` goes through its parts tree. A test fails if any other file uses OpenCascade's STEP reader. |
| `tree_paths.py` | The one rule for a part's path in the tree. |
| `scan.py` | The `scan` job: the parts tree from the STEP text, named exactly as OpenCascade names it. |
| `process.py` | The `process` job: reads the STEP with OpenCascade, makes triangles, and writes the part list and the raw GLB. |
| `mesh.py` | Triangles for each different shape, made once, within 0.6 mm of the real surface. |
| `part_list.py` | The part list: each different shape measured once, from its triangles, and every placed copy. |
| `fasteners.py` | Which parts are screws, bolts, nuts and washers, by name first and then by shape. |
| `export_glb.py` | The raw GLB, from OpenCascade's glTF writer, with each part's path in `extras.part`. Triangles only: loose lines and points are left out. |
| `step_index.py` | An index of every record of a STEP file and the records it points to, kept in files on disk, not in memory. |
| `cut.py` | Which records a set of sub-assemblies needs, and writes them as a smaller STEP file: a cut-out. |
| `pieces.py` | The `cut` job: plans the pieces, so each fits in memory, and cuts them out. |
| `step_parts.py`, `find_module.py` | `kinemate-find-module`: finds a module inside a line by its part shapes, from the part list. |

## Add a job or a step

1. Add its request to `WorkerRequest` in `packages/schema/src/worker.ts`, and a new `Step` if it
   shows on the processing card. Give a new step its words under `processing.steps` in
   `packages/words/src/en/workspace.ts`, and add it to its job's list, `STEPS` in
   `apps/web/src/components/workspace/processing-card.tsx`.
   A step that can't count gets a measured speed in `estimate.ts`.
2. Run `pnpm --filter @kinemate/schema json`.
3. Write the job as a function that takes the request, and add it to `JOBS` in `__main__.py`
   through a small function that imports it, as the others do.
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
on purpose. It knows the `hello`, `scan`, `cut` and `process` jobs (its `cut` makes two pieces of the whole file), and saves and opens a pretend reopen
copy like the worker. A `stand-in: <mode>` comment in the STEP file, or a `stand-in-mode` file in the job
folder, picks what it does. The first helper in the browser tests runs the real worker.
