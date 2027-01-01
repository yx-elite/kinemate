# Geometry

What Kinemate does with a STEP file after you import it, how long each step takes, and where the
results are kept. How the web app talks to the Python worker is in [worker.md](worker.md).

## The parts tree, within seconds

Reading a big STEP file in full with OpenCascade takes minutes. But the parts tree, the list of
every sub-assembly and part, is written plainly in the file's text. So Kinemate reads the tree
first, with a quick scan of the text, and shows it before anything else.

1. **Import.** The STEP file is copied into the workspace as a new revision, such as `rev01`. At
   the same time this computer keeps its own copy (see [Local copies](workspace-files.md#local-copies)).
2. **Scan.** Right after the import, the builder's computer runs the `scan` job. It reads the file
   in 16 MB pieces and keeps only the records that make the tree. Memory stays small, even for a
   2 GB file.
3. **Save.** The tree goes into `cache/rev01/r5/tree.json` in the workspace. Teammates read it
   from there, so their computers never scan the same file again.
4. **Show.** The Model page shows the tree as a card on the left of the 3D stage. On a phone it is
   a drawer. The stage says the 3D model is on its way, until processing has made it.

Only the builder runs jobs, and only while holding the lock. A teammate who opens the Model page
sees the tree as soon as the builder's scan has saved it.

### Paths and copies

Every node in the tree has a **path**: the names from the top down, such as
`Line/Conveyor:1/Leg 870:3`. Later steps use the same path for the same part, so the AI, the 3D
view and saved motion all agree on what a part is.

- Names come out exactly as OpenCascade gives them, so a path is the same after the quick scan and
  after the full read. A test checks this, part for part, on the test machines.
- When two siblings share a name, the second gets ` #2`, the third ` #3`, and so on.
- A top part or assembly with no name in the file is called "Unnamed", in every language.
- A `/` inside a name, such as "Bracket L/R", becomes `∕` (a division slash, which looks the
  same), so `/` only ever splits a path into its names.
- Parts that are copies of one design, such as six pallets, share a `design`. The tree shows them
  as one row, "Pallet ×6", which opens to show each copy.
- Names outside English, such as "Förderband" or "输送带", and names with a `;` come through
  unchanged.
- Most design programs write such letters as STEP codes (`\X2\00F6\X0\` for "ö") or as UTF-8.
  Some old ones write one raw byte per letter in Windows Western (CP1252). Both reads use one
  rule (`text_page` in the worker's `scan.py`): a file whose text is all valid UTF-8 is read as
  UTF-8, any other file as CP1252. Checking a 2.25 GB file takes about 1 s. The test conveyor
  names its motor "Gear Motor 90W – Antrieb Förderband" in raw CP1252, so the tests meet this case.

### How fast

Measured on a Mac with an Apple M4 with warm files, the middle of 3 runs:

| File | Size | Parts and sub-assemblies | Scan | Peak memory | Full OpenCascade read, for comparison |
|---|---|---|---|---|---|
| Conveyor sample | 54 MB | 475 | 0.07 s | 82 MB | 7.3 s |
| Full machine | 220 MB | 10,741 | 0.22 s | 100 MB | 37.7 s |
| Big sample | 546 MB | 4,751 | 0.41 s | 84 MB | 76.4 s |
| Biggest sample | 2.25 GB | 19,001 | 1.6 s | 114 MB | not measured |

The scan time includes starting Python. Peak memory is the worker's own, the number
`/usr/bin/time -l` shows, and it hardly grows with the file.

On screen, in the browser, the tree shows 0.06 s (conveyor sample) and 0.12 s (big sample) after
the import ends, and 0.26 s and 1.4 s after you choose the file. `pnpm e2e:local` measures this
again on a computer that has the sample files.

## Processing: the part list and the 3D model

Right after the scan, the builder's computer starts the `process` job. It reads the STEP file in
full with OpenCascade and writes the part list, `cache/rev01/r5/parts.json`: every placed part
that has a solid shape, with its path from the tree, where it sits and its box, and each different
shape measured once (volume, area, moments and colour). All lengths are in mm, even for a STEP
file written in inches. A part whose colours are on its solids or its faces, as many programs write a
part made of several solids, gets the one that covers the most of it, and none when more of it has no
colour. Parts with no volume, such as surfaces or sketches, are left out and listed under `skipped`. Kinora reads the part list through its tool box (see [ai-runs.md](ai-runs.md)). Then the job makes the 3D model,
which the Model page shows.

It runs in six steps. The Python worker runs the first four and starts `model` by writing a raw
GLB. The pack program in Node finishes `model` and runs `far` (see
[The pack program](worker.md#the-pack-program)). A file too big to read whole has one more step
first, `cut`:

| Step | On screen | What it does | Progress |
|---|---|---|---|
| `cut` | Splitting the file | Only for a file too big to read whole: cuts it into pieces (see [Piece by piece](#piece-by-piece)) | A real count of pieces |
| `read` | Reading the file | OpenCascade reads the STEP text | An estimate |
| `shapes` | Building shapes | OpenCascade builds every shape | An estimate |
| `triangles` | Creating the mesh | OpenCascade turns each different shape into triangles, within 0.6 mm | A real count, in 20 batches |
| `parts` | Creating the part list | Kinemate measures each different shape | A real count, such as "412 of 991 shapes" |
| `model` | Creating the 3D model | The worker writes a raw GLB, then the pack program compresses it and shares repeated parts | A moving bar, with no count or time |
| `far` | Creating the low-detail model | The pack program makes a lighter copy for far away | A moving bar, with no count or time |

When this computer has processed the same STEP file before, `read` opens the
[fast reopen copy](#the-fast-reopen-copy) instead, and `shapes` is skipped.

OpenCascade reads in one long call that can't report back, and Python can't run anything else
meanwhile. So for the first two steps the helper shows an estimate from the file size and the
measured speed: about 45 MB of STEP text per second for reading, and 8 MB per second for building
shapes. Opening the fast reopen copy instead goes at about 84 MB of STEP text per second, and the
worker says so, so that estimate ends on time too. The bar moves with the time and stops at 95 % until the step really ends, and the text
always says "about". A slower computer just says "almost done" for longer.

### How long and how much memory

Measured on a Mac with an Apple M4 and 16 GB with warm files, the middle of 3 runs, by
`pnpm e2e:local`. Each step's seconds come from `model.json`. "To the preview" runs from the end of
the import until the browser has drawn the model. Peak memory is the worker's own, measured the
honest way (see [worker.md](worker.md)); it equals `/usr/bin/time -l` on the same run.

| File | Size | Placed parts | Read | Build shapes | Triangles | Part list | 3D model | Far view | To the preview | Peak memory |
|---|---|---|---|---|---|---|---|---|---|---|
| Conveyor sample | 54 MB | 409 | 1.1 s | 6.2 s | 1.2 s | 0.2 s | 0.8 s | 0.3 s | 11.2 s | 1.12 GB |
| Full machine | 220 MB | 9,292 | 4.7 s | 32.1 s | 4.4 s | 0.7 s | 4.2 s | 1.3 s | 46 s | 2.42 GB |
| Big sample | 546 MB | 4,090 | 12.1 s | 62.2 s | 11.8 s | 1.5 s | 5.2 s | 0.4 s | 101 s | 4.45 GB |

Building the shapes inside OpenCascade is more than half of every run, and Kinemate can't speed it
up from outside. The rest of "to the preview" is starting Python and Node, the scan, and loading
the file in the browser (about 0.15 s for the conveyor). The browser tests draw with a software
graphics card, which needs about 12 s more for the full machine's 12.5 million triangles; the
46 s is with the Mac's own graphics.

In the browser, `pnpm e2e:local` checks that the screen never stands still for more than 2 s
from the import to the end. Measured: at most 1.0 s (middle of 3 runs). At the halfway point of
the big sample's `shapes` step the estimate said 68 s, and the step took 64 s.

### Measuring from the triangles

The part list measures each shape from its triangles, which the 3D model needs anyway. The exact
volume and area need OpenCascade to integrate over every curved surface, which took a quarter of
the whole job. On the conveyor sample, measuring from the triangles took 0.07 s instead of 2.9 s.
Half the shapes land within 0.1 % of the exact numbers, and 95 % within 1.3 %. The worst was 2.4 %
in volume (a small, very curved part) and 6 % in one moment. That is close enough to tell a pallet
from a roller. The `find-module` check makes no triangles, so it measures exactly.

Triangles are enough to [match two files](#matching-two-revisions) too: two real exports gave the same numbers for all 72 shapes they share.
Measuring exactly gave the same matches, but took 38 s instead of 1.5 s on the big sample, and 3.0 s instead of 0.2 s on the conveyor.

### The 3D model

The worker meshes each different shape once and writes `raw.glb` with OpenCascade's glTF writer:
one node per placed part, in the tree's order, with its STEP colour. Parts with no colour get a
plain grey. Every placed part with a solid gets its path in `extras.part`, and the worker checks
that each node's name matches the tree, or the job fails.

The writer also writes loose edges and points, such as sketch curves and reference circles, as
lines and points. They are not parts, so the worker leaves them out: `raw.glb` holds triangles
only. The data they used stays in the file unused, and the pack program drops it.

The pack program then makes two files:

- `model.glb`: the model to look at. Identical meshes are stored once and compressed with
  meshoptimizer. Copies of one design, such as six pallets, are drawn together in one draw call
  (`EXT_mesh_gpu_instancing`), and the node lists the path of each copy in `extras.paths`, in
  order. So every drawn copy still knows which part it is, for picking parts.
- `model-far.glb`: the same model, simplified to stay within 3 mm. It has the same nodes and paths
  in the same order. The Model page shows it first.

The Model page shows `model-far.glb` on the stage at once, then `model.glb` in its place. What you
can do there is in [viewer.md](viewer.md). The
preview loads the two model files and nothing they point at, so a model file someone changed can't
make the browser fetch anything else.

| File | `model.glb` | Draw calls | Triangles | `model-far.glb` | Far triangles |
|---|---|---|---|---|---|
| Conveyor sample, 54 MB | 4.07 MB | 128 | 1.26 million | 1.30 MB | 0.24 million |
| Full machine, 220 MB | 17.1 MB | 675 | 12.5 million | 7.06 MB | 2.47 million |
| Big sample, 546 MB | 4.83 MB | 131 | 12.6 million | 2.06 MB | 2.42 million |

The big sample is the conveyor sample ten times over, so sharing draws its ten copies of each part
together: the file is hardly bigger than the conveyor's.

### The memory rule

Before a heavy job starts, the helper checks that the file fits in this computer's memory:

> whole file if `8 × STEP size + 1 GB` is at most 80 % of this computer's memory

80 % leaves room for the system, the browser and the helper. It uses the computer's total memory,
not its free memory, which changes every second. On a 16 GB computer the largest whole file is
about 1.47 GB; on 32 GB about 3.1 GB, and on 64 GB about 6.3 GB.

How the numbers were checked, with the whole `process` job, triangles and 3D model included. Both
columns count a GB as a billion bytes:

| File | Peak | The rule says |
|---|---|---|
| Conveyor sample, 54 MB | 1.12 GB | 1.50 GB |
| Full machine, 220 MB | 2.42 GB | 2.83 GB |
| Big sample, 546 MB | 4.45 GB | 5.44 GB |

The pack program uses far less than the worker (0.34 GB for the conveyor). The rule leaves at
least 14 % to spare. The peak changes by about 10 % from run to run. A file the rule says won't fit
is read [piece by piece](#piece-by-piece), by itself. Tests set `KINEMATE_MEMORY_GB` to pretend
the computer is small. The numbers live in one place, `packages/geometry/src/memory.ts`.

### Piece by piece

A file too big for this computer is cut into pieces that each fit, and the pieces are read one
after another. Nothing asks first: the processing card says "Piece by piece · 3 of 12" and why, in
one line, such as "This file needs about 19 GB of memory and this computer has 16 GB." The result
is the same part list and the same 3D model as a whole read, with `"mode": "pieces"` in
`model.json`.

1. **Cut** (`cut`, "Splitting the file"). The worker reads the STEP text, without OpenCascade,
   and plans the pieces. A piece holds whole sub-assemblies. Each piece may hold as many bytes of
   STEP as the largest file that fits whole, by the memory rule: about 1.47 GB on 16 GB. A
   sub-assembly too big for one piece is split one level deeper, into its own sub-assemblies, as
   often as needed. Then the sub-assemblies are packed into as few pieces as fit, about evenly.
   Each piece is written as its own small STEP file, a cut-out, into this computer's local cache
   (see [workspace-files.md](workspace-files.md#local-copies)). A part too big to fit alone fails
   with "The part … alone needs more memory than this computer has."
2. **Read each piece** (`read` to `model`, as for a whole file). Each piece gets its own fast
   reopen copy. A cut-out keeps everything its parts need, so a part is drawn from the same
   records as in the whole file. A part shared by two pieces belongs to just one, so every part is
   drawn once. Its path is the one it has in the whole file, even where the cut-out names it
   differently, such as "Box" instead of "Box #2". A piece with no solid part, such as a
   sub-assembly of surfaces, only adds its parts to those left out. The file fails with "no solid
   parts" only when no piece has one.
3. **Join.** The helper joins the part lists, in the order of the parts tree, and the pack program
   joins the raw GLBs into one model (see [The pack program](worker.md#the-pack-program)). The cut
   job writes that tree itself, the same one the scan makes, so the join never waits for the scan.

How the cut-out knows what to keep: a STEP file is a list of numbered records that point to each
other. A sub-assembly's cut-out keeps its products and placed copies, and everything they point to,
such as shapes and units. Some records point the other way, at a part, such as its colour or the
link to its solid. Each such record, and what only it leads to, is kept when what it points to is
kept. Lists that name every coloured face of the file keep only the faces of the cut-out. The index
of records lives in files on disk, not in memory (`step_index.py`).

What the 2.25 GB sample measured, on the Mac with an Apple M4 and 16 GB, by
`apps/web/e2e/pieces-local.spec.ts`:

| File | Size | Needs whole | Pieces | Placed parts | Cut | Read | Build shapes | Triangles | Part list | 3D model | Far view | To the preview | Peak memory |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Biggest sample | 2.25 GB | about 18 GB | 2, of 1.11 and 1.14 GB | 16,360 | 28.2 s | 56.5 s | 258.7 s | 48.9 s | 6.3 s | 18.1 s | 0.5 s | 444 s | 7.91 GB |

Each step's seconds add up both pieces. The peak is the highest of all the jobs, and stays well
under the 12.8 GB that 80 % of 16 GB allows. The cut job alone takes about 25 s and 0.71 GB on
this file: its index and its marks live in files on disk, so its memory hardly grows with the
file. A second run of the same file opens each piece's fast reopen copy and skips building shapes.

## The processing card, Cancel and errors

While a job runs, the Overview shows a processing card above the source files, and the Model page
shows the same card floating at the bottom of the stage. It lists the steps, ticks the done ones,
and shows the bar, the count or the time left under the one that runs. Each revision row also says
how far its processing is, in one line: "Processing · Building shapes · about 1 min left", "Ready ·
409 parts · 3D file 4.1 MB", the error, or "Not processed".

- **Cancel** asks nothing. It ends the worker and every program it started, deletes the job's
  folders, and the row says "Not processed", with **Process**.
- **A crash** keeps the worker's last 20 log lines. The row shows "Processing stopped unexpectedly"
  with **Details**, which shows them, and **Try again**.
- **Stop building** cancels the module's jobs, because only the builder processes. A row that
  failed still says why.
- **Someone took over**: the old job saves nothing. It checks the lock right before it saves.

Jobs wait in two lanes. Quick jobs, such as the scan, run at once. Heavy jobs, such as `process`,
run one at a time, so two big files never fill the computer's memory together. A revision's
`process` also waits until its scan has ended, so the parts tree shows first and the two never read
the same file at once. Older revisions are processed only when you press **Process** on their row.

### What teammates see

A job runs on the builder's own disk, where teammates can't see it. So each job also writes a
`job.json` into a `.job-<id>/` folder in the revision's cache: who runs it, which step runs, and a
beat number that the builder's helper raises every 5 s. Nothing else of the job goes there. Teammates then see "Engineer A's computer is processing rev02 · Building shapes", with
no Cancel and no time left. If the beat stands still for 2 minutes, they see "Processing stopped on
Engineer A's computer". Like the lock, this compares only the beat number, never the clocks of two
computers.

## The fast reopen copy

Building the shapes is the slowest step of processing, and its result is always the same for the
same STEP file. So after the worker reads a STEP file with OpenCascade, it also saves
**OpenCascade's own binary copy** of what it read: every shape already built, with its name, its
colours and its place in the parts tree. The file is `reopen-r2.xbf` (XBF is OpenCascade's binary
document format).

**Where it lives.** On this computer's own disk, next to the local copy of the STEP file, never in
the workspace:

| System | Where |
|---|---|
| macOS | `~/Library/Caches/Kinemate/steps/<SHA-256>/reopen-r2.xbf` |
| Windows | `%LOCALAPPDATA%\Kinemate\Cache\steps\<SHA-256>\reopen-r2.xbf` |

It is as big as the shapes, and only this computer's worker reads it, so teammates never get it.

**When it is made.** The first time this computer processes a STEP file, right after building its
shapes. Saving it takes a fraction of a second. If saving fails, such as on a full disk, processing
goes on without it.

**When it is used.** Every time this computer processes the same STEP file again: after a crash or
**Cancel**, after the cache was deleted, or when a newer Kinemate makes the 3D files a new way. The
worker then opens the copy instead of reading the STEP, and the step "Building shapes" is skipped:
the shapes are already built. Later milestones use it to measure parts, take close-up pictures and
check design changes.

**How big and how fast.** Measured on a Mac with an Apple M4 and 16 GB, warm files, each in a
new worker program, the middle of 3 runs:

| File | STEP | Copy size | Shapes from the STEP | Shapes from the copy | Peak memory, STEP vs copy | Saving the copy |
|---|---|---|---|---|---|---|
| Conveyor sample | 54 MB | 22.3 MB | 7.0 s | 0.62 s | 0.67 GB vs 0.21 GB | 0.17 s |
| Full machine | 220 MB | 94.3 MB | 34.4 s | 2.5 s | 2.21 GB vs 0.48 GB | 0.84 s |
| Big sample | 546 MB | 223.4 MB | 70.6 s | 6.5 s | 4.44 GB vs 1.01 GB | 2.0 s |

"Shapes from the STEP" is reading the text and building the shapes; "from the copy" is opening the
copy. Both end with the same shapes. A test checks that a job from the copy gives the same parts,
names, colours, paths and 3D file as a job from the STEP, on the test conveyor. On the conveyor
sample, the whole worker job takes 2.8 s from the copy instead of 9.2 s.

**Always in step with the revision.** The copy sits in a folder named by the STEP file's SHA-256,
a fingerprint of every byte, and a revision's STEP file never changes. The worker reads only this
computer's copy of the STEP file, and one copied from the workspace is checked against that
SHA-256 first. So the copy can only be made from, and opened for, the file it is named after. The `r2` is the read recipe: a newer Kinemate that reads
STEP files differently, such as with a newer OpenCascade, raises it and never opens an older copy.

**Safe to delete.** It is only a copy. **Settings → Workspaces → Clear local copies** deletes it
with the STEP copies, and the next processing reads the STEP file and saves a new one. A copy that
can't be opened, such as one cut short, is skipped: the worker reads the STEP file instead and
saves a new copy. If a damaged copy ever makes the worker crash, Kinemate deletes it and reads
the STEP file once more, without a click.

## Opening a processed module

Opening a processed module never starts the worker. The Model page reads the parts tree and the 3D
model straight from the workspace's `cache/`, on the builder's computer and on every teammate's.
The browser tests check that a teammate's helper starts no job.

How fast, from clicking **Model** to the tree and the drawn preview on screen. Measured by
`pnpm e2e:local` on a Mac with an Apple M4 and its own graphics, with warm files and a new browser
each time, the middle of 3 runs:

| File | Opens in | Goal |
|---|---|---|
| Test conveyor | 0.21 s | under 1 s |
| Big sample, 546 MB | 0.35 s | under 2 s |

The browser tests that run on every push use software graphics, which take about 1 s more to draw
the first picture. People never use those, so the speed is checked with the Mac's own graphics.

**It fixes itself.** When you start building a module, Kinemate looks at the revision it is on, the
newest unless a restore chose another. If
its parts tree, its part list or its 3D model is missing or can't be read, it processes it again,
without a click. So a crash, a deleted `cache/` folder, a shared folder that copied only half or a
newer recipe all end the same way. Older revisions wait until you
press **Process** on their row. A failure that would only come back, because the file isn't STEP,
OpenCascade can't read it or finds no solid in it, it needs more memory than this computer has, or
the workspace's copy changed, stays on the row instead. It runs again only when you press **Try
again**.

## Matching two revisions

When a machine comes back from the design program as a new STEP file, its motion, its look and its
tours still name the parts of the old one. `matchParts` in `packages/geometry/src/match-parts.ts`
says which old part is which new part, and what changed. It is a plain function: two part lists go
in, one answer comes out. It reads no file and starts no program, and no AI has a part in it. It
refuses two part lists of different recipes, because their numbers can't be compared: process both
revisions with the same Kinemate first. No screen uses it yet. "Keeping your work" below is what it
is for.

Its answer is a `PartsMatch` (`packages/schema/src/parts-match.ts`):

| Field | What it holds |
|---|---|
| `shift` | How far the whole machine went, when it is drawn somewhere else now |
| `parts` | Each old part with its new path, and what changed: `moved` (how far on top of `shift`, and whether it is turned), `reshaped` (by what share, and whether it is a mirror image), `renamed`, `regrouped` (another sub-assembly holds it) |
| `assemblies` | The same for sub-assemblies, which motion can name too. `swapped` means that only its place says it is the same one, such as another gripper on the same flange |
| `removed`, `added` | What only the old, or only the new, revision has |
| `unsure` | Old and new things that fit each other equally well, with nothing to say which is which. It is never a guess |

What is in no list didn't change, so two equal revisions give an empty answer. A sub-assembly with a
new name is one line, not one for each part in it. `newPaths` in the same file gives the new path of
any old one, also of one that is in no list.

### How it finds a part

The surest signs come first, so a weaker one never takes a part that a surer one finds:

1. **What stayed or moved together.** The same shape in the same place, from the top of the tree
   down. Before that, it finds out how far the whole machine went, and in each sub-assembly which
   parts went the same way. So a row of rollers that moved by one roller is six rollers that moved,
   and not one that jumped from the first place to the last.
2. **Sub-assemblies** with the same name, or with more than half of the same shapes. Then the same
   among all that is left, for what is under another sub-assembly now.
3. **Sub-assemblies with another size in the name**, such as "Tray L900" and "Tray L1000", and last
   one that stands in the place of an old one.
4. **Parts that moved alone**, with the same name and shape. Then the same name with a new shape, the
   same shape with a new name, another size in the name, more than half of the same words in the name,
   and another part in the same place. First inside their sub-assembly, then anywhere in the machine, where
   the last two say too little. So a chute cut short under a shorter cover stays a chute, though the cover
   that is gone lay where it ends now. A screw or a nut that is gone is never looked for in another
   sub-assembly: a machine has hundreds of each.

- **The same shape** means that volume, area and all three moments are within 1 %, so a part with a
  new small hole is still found. Each shape is compared with the smallest of its group and never with
  its neighbour, so a row of sizes that each differ a little never becomes one shape.
- **A new shape** (`reshaped`) is told by two limits. A part that lies in the same place of its own
  coordinates has the same triangles, so there a millionth is a real change, such as one small hole.
  Drawn somewhere else in them, its triangles are others: then it takes 1 %, or a side of its box that is
  0.1 mm longer or shorter. Of 1,173 real shapes drawn anew in 17 ways, nine in ten always gave the same
  numbers, and the worst, a curved hose, was 0.73 % off.
- **Copies** with the same name and shape are the same to everyone, so the nearest is taken. One that
  went more than 400 mm among others like it counts as removed and added, unless it is still in its
  sub-assembly with the same copy number.
- **A move** counts from 0.1 mm, and from 1 mm for a part drawn anew another way up. A part with a new shape moved only as far as both of its ends did: a
  rail made longer at one end has not moved.
- The order of the parts in the files changes nothing, and the same two files always give the same
  answer.

Every part is looked up by its shape and place first, and what is left is compared only with what it
could be, such as the others with its name. So a machine of 10,000 parts takes about 0.15 s on a Mac
with an Apple M4. The slowest case is one shape thousands of times with no names, each moved another
way: under 2 s for 5,000 and about 20 s for 16,000.

### What it can't tell

- Which of several equal copies is which, once their names and their places are both new.
- Whether a round part, such as a roller or a screw, turned about its own centre line. Nobody can see
  that, so it isn't `turned`. A part that turned half round, so that the box around it is the same
  again, isn't either.
- A change under 1 % that leaves the box as it is, such as a moved hole, on a part that is also drawn
  somewhere else in its own coordinates. Some programs do that to a part that moved.
- Whether a part with a new shape, or one drawn anew, is turned too.
- Whether a part is a mirror image, when two sides of its box are equal or its volume leans to no
  corner. When it can tell, the part is `reshaped` with `mirrored`.
- That a whole machine is turned. It only finds how far it went. "Keeping your work" sees the turn when
  every part that is still the same made it.
- What became of a part with no solid shape, such as a sketch. It is where its sub-assembly is.
- That a part is a sub-assembly now, or the other way round. It counts as removed and added.

## Keeping your work

A new revision must not cost you your work. `keepWork` in `packages/geometry/src/keep-work.ts` puts
the motion, the look, the saved views, the showcase tours and the placement of the old revision onto
the parts of the new one. It is a plain function too, with no AI: the match, both part lists and the
saved work go in. Out come the new files, a few questions, and a list of what else changed. No
screen uses it yet.

`previewUpdate(root, moduleId, "rev02", answers)` does this for a module and saves nothing, so anyone can
look. Its `draft` says that a draft of Kinora's waits, which the update would end. `updateModule` does the same and saves it (see "Updating to a new STEP file" in
[workspace-files.md](workspace-files.md)). Both need the part lists of both revisions, so they wait until
the new file is processed. The match is worked out each time: for 10,000 parts that and the rest take
about 0.2 s, less than reading it from a slow drive.

### What goes where

- **Names.** Every list of parts gets the new names (`keep-names.ts`). Each part keeps what was said of
  it, wherever it is now: also when its sub-assembly was dissolved, or another one holds it. Nothing is
  said of a part it wasn't said of before. A list that named a sub-assembly still names it, while all that
  is in it goes the same way, and a new part in it goes along. A part that is gone leaves its list.
- **What is hidden** stays hidden, and in doubt a part is hidden too, because it must not come back in a
  file for a customer. So a new part is hidden when it may be what a hidden one became that is gone: it
  stands where that stood, or has its name but for the numbers in the same sub-assembly, such as a drive in
  its next size at another place. It is hidden too when all else in its sub-assembly is, and when it may be
  a hidden one and nobody said which. The parts beside a slide use the same rule (`heirsOf`).
- **What moves** goes where its own parts went, turned too: its axis, its pivot, its pins and the
  top of a belt. Its travel, its steps, your times and your approvals stay. When more than half of
  its parts went one way, that is its way. What is mounted on it goes along. How a slide or a turn went is
  worked out with what holds it (see "How a slide or a turn went" below).
- **A station** goes with the belt or the lift that holds things there, else with the thing that is drawn
  at it, else with the fixed part right under it, such as a nest, else with the whole machine.
- **Cameras** of views and tours go with what they show: the parts they were made for, what they
  follow, or what the shot's step moves. A camera that shows more than one place goes with the whole
  machine, and so do a walk and the floor.
- **A whole machine that turned**, as in a file saved another way up, takes the views, the floor, its
  front and its up axis along. It counts as turned when 90% of its parts turned the same way, so a designer
  can move a few parts as well.
- **Materials** stay on their parts. When the one copy you chose a material on is gone, another copy
  of the same shape keeps it. Your answers about **fasteners** go by a part's name, so they need no
  change, and a part with a new name takes its answer along.

### How a slide or a turn went

A part list only says where each part lies, never why. A block looks the same after half a turn, and a slide
drawn at the other end of its rail went just as far as one whose whole unit moved. So `part-stories.ts` has one
rule. It takes the parts of the slide and what holds it, and tries every simple story of how they all came
to lie where they are:

- What holds the slide went one way: with the machine, as some of its parts did, or turned or mirrored.
- The slide stands on it where it stood, elsewhere on its travel, or off its travel.

Each story costs one for each thing the designer must have done for it:

| What | Costs |
|---|---|
| A part the story doesn't explain | 1 each |
| A turn that keeps the machine's top up, or a mirror from side to side | 1 |
| Any other turn or mirror | 2 |
| What holds the slide left the rest of its sub-assembly behind | 1 |
| Another sub-assembly of the machine that the story doesn't explain, when the slide is in none of its own | 1, however many parts it has |
| The slide is drawn elsewhere on its travel | 1 |
| The slide is off its travel | 2 |

The cheapest story counts. When several cost the least, nobody can tell which one is true, and what they
don't agree on is a question: `way` for where it goes, `place` for where it stands. The answers of all of
them are offered. A slide that is unchanged, or that moved whole with its unit, costs nothing, so it
asks nothing.

A turn or a mirror can change the way a thing goes, and most small parts look the same after one. So the
parts must say that there was one:

- One that explains no more than the thing going straight to its place, with all that went along, is no
  story. A door handle that was moved a little on its door still turns the way it did, and nobody is asked.
- One that changes the way, and that no part looks like, never costs less than a story that keeps the way
  and explains as much. A handle on the other side of a plain door keeps its way, and that is a question.

This is the same for a thing mounted on another one, such as a handle on a door or a belt on a lift: it
may have gone another way than what it is on.

What holds a slide is what its parts touch at the start, in the middle and at the end of its travel, such as
its rails. What only rides on it or lies beside one end is left out. When nothing touches it so, it is
all that is fixed in the smallest sub-assembly around it.

`known-units.test.ts` makes units from a seed: slides and turns with 1 to 6 parts of their own and 1 to 6 fixed
ones, with screws in one plane and loose riders, redrawn, mirrored, turned round or moved whole, alone or on a
door that went its own way. It knows what was done to each. It fails when something else comes out and nobody was asked, when the truth is not among the
answers, or when an unchanged one asks.

### The questions

Only what a part list can't tell becomes a question (`UpdateQuestion` in
`packages/schema/src/keep-work.ts`), and only for what moves. Each says what it is about, has the
old and the new value to show, and an answer Kinemate suggests. They come in this order:

| `asks` | When | Suggested |
|---|---|---|
| `which` | All parts of something that moves are gone, or several parts fit equally well | It keeps its old names and its steps, and nothing you see moves. For parts that fit equally well: in their order |
| `way` | Its unit was turned or mirrored and no part of it shows that, or several ways fit as well | The axis of the likeliest story, and the one it has when that is as likely. More that fit as well are in `others` |
| `place` | It is drawn past the end of its travel now | `moved`: its motion moved along with it |
| `travel` | A part of it, or a fixed part that touches it, such as its cylinder, has a new size or shape, or a new one is in its place | The same travel. `named` is only a hint: the number in the new name, where the old name had the travel |
| `place` | It is drawn at another point of its travel, and what holds it stayed | `same`: its motion stays where it was, and `modelledAt` says where it is drawn now. When it may stand at more than one point, the rest are in `others`, and a number from there is an answer too |
| `reach` | The new file moved a place it takes something from, or puts it down at, and its steps still end where they did | The end that brings it there |
| `joins` | New parts are in a sub-assembly that moves as one, or touch only things of one slide or turn | They move along |

Among equals, what has the most steps comes first. Things that are drawn alike and changed alike,
such as four stops with the same new cylinder, share one question. A new screw asks nothing. An
answer that doesn't fit its question counts as none.

With another travel, a step that went to the end goes to the new end, and none goes past it. A step whose
place changed so loses its approval, because you approved the old one.

**`reach`** plays the old and the new cycle and compares each `pass` step to or from a slide or turn
(`ask-reach.ts`). In the old one the thing and what takes it met at one point. That point goes with the
thing on one side and with the slide or turn on the other, each in its own frame, so a unit that turned
counts right. When the two are more than 1 mm apart in the new one, `off` says how far, and `steps` which
steps of which slide or turn would bring it there. Hand-overs that miss by the same share one question. When no
one step can do it, such as past the end of the travel, sideways, or with an arm of several joints, `steps` is
empty: the answer changes nothing, and the question only says that you must look at that place. What a slide
holds from the start has no `pass` step. When only the slide is drawn elsewhere, and not what it holds, that is
a `reach` question too, with `passes` empty. What takes things by itself (`carries`), and what lies on a belt
or the ground at no station, isn't looked at.

Kinora can look at one question for you: see "One question of the compare page" in [ai-runs.md](ai-runs.md).

Every question without an answer gets the suggested one, and stays in the motion as `toCheck` (see
[motion.md](motion.md)). The next update takes it along: its names, and its axes when its unit turned.

### The list of changes

All that no question is about is in the list (`ChangeLine`), so that a sub-assembly that moved is
one line and not 200:

- **Moved:** parts that went the same way, by the same distance, are one line, wherever they are in
  the machine. Equal copies stand in for each other here. The 20 ways that most parts went have a
  line each, and the rest share one.
  A line of several things also names one of them and the one that stands where it went (`pair`), for the
  dimension on the machine. The two lists of a line have an order each, so never take the first of both.
- **New shape, new name, in another sub-assembly:** one line for each sub-assembly.
- **Removed, added:** one line for all that touch each other or were in the same sub-assembly, such as a
  lamp with its bracket and its screws.

A line names a sub-assembly in place of its parts when more than half of them changed that way.
`parts` says how many parts it is about. `compare-words.ts` in the web app makes its title: one name as it is,
"Parts of Cable Tray" for more than six names in a sub-assembly that is still there, and else the biggest one's
with how many names more, such as "Lamp and 2 more". A part that has another name now says the one it had.

### What it can't tell

- That a unit changed in a harder way than the file shows. When a simpler story draws the very same file,
  that one counts, and there may be no question. An example is a unit of plain blocks that was mirrored, with its
  slide redrawn too, that looks just like one that only moved. It happens most for a slide in no sub-assembly
  of its own, because parts of the machine that stayed then say nothing.
- That something that takes things by itself (`carries`) should go to another place now, or that something
  must stop elsewhere on a belt or the ground with no station there.
- Where to take a thing that got bigger. A gripper that takes it at its top may need another height.
- That a move goes through something now. It only looks at where things are taken and put down.
- That a belt runs at another speed over a drive pulley of another size. `drivenBy.diameter` stays.
- That a belt got thicker. Its top goes with its parts, not with their new size.

## Where results are kept

| What | Where |
|---|---|
| The parts tree | `<module>/cache/revNN/r5/tree.json` in the workspace |
| The part list | `<module>/cache/revNN/r5/parts.json` in the workspace |
| The 3D model | `<module>/cache/revNN/r5/model/`: `model.glb`, `model-far.glb` and `model.json` with the counts, in the workspace |
| A running job's `job.json`, for teammates | `<module>/cache/revNN/r5/.job-<id>/`, removed when the job ends |
| A running job's request, log and result | The local cache's `jobs` folder on the builder's computer, removed when the job ends |
| This computer's copy of each STEP file, and its fast reopen copy | The local cache, by the file's SHA-256 (see [Local copies](workspace-files.md#local-copies)) |

`r5` is the recipe number. A newer Kinemate that makes the files differently writes into `r6`
beside it, so two Kinemate versions on one team never mix their files. Every cache file also names
the STEP file's SHA-256, and a file that doesn't match its revision is ignored and made again.

Everything in `cache/` can be made again from the STEP file, so it is safe to delete.
