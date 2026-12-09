# Geometry

What Kinemate does with a STEP file after you import it, how long each step takes, and where the
results are kept. How the web app talks to the Python worker is in [worker.md](worker.md).

## The parts tree, within seconds

Reading a big STEP file in full with OpenCascade takes minutes. But the parts tree, the list of
every sub-assembly and part, is written plainly in the file's text. So Kinemate reads the tree
first, with a quick scan of the text, and shows it before anything else.

1. **Import.** The STEP file is copied into the workspace as a new revision, such as `rev01`. At
   the same time this computer keeps its own copy (see [Local copies](workspace-files.md#local-copies-of-step-files)).
2. **Scan.** Right after the import, the builder's computer runs the `scan` job. It reads the file
   in 16 MB pieces and keeps only the records that make the tree. Memory stays small, even for a
   2 GB file.
3. **Save.** The tree goes into `cache/rev01/r1/tree.json` in the workspace. Teammates read it
   from there, so their computers never scan the same file again.
4. **Show.** The Model page shows the tree as a card on the left of the 3D stage. On a phone it is
   a drawer. The stage says the 3D model is on its way.

Only the builder runs jobs, and only while holding the lock. A teammate who opens the Model page
sees the tree as soon as the builder's scan has saved it.

### Paths and copies

Every node in the tree has a **path**: the names from the top down, such as
`Line/Conveyor:1/Leg 870:3`. Later steps use the same path for the same part, so the AI, the 3D
view and saved motion all agree on what a part is.

- Names come out exactly as OpenCascade gives them, so a path is the same after the quick scan and
  after the full read. A test checks this, part for part, on the test machines.
- When two siblings share a name, the second gets ` #2`, the third ` #3`, and so on.
- Parts that are copies of one design, such as six pallets, share a `design`. The tree shows them
  as one row, "Pallet ×6", which opens to show each copy.
- Names outside English, such as "Förderband" or "输送带", and names with a `;` come through
  unchanged.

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

## Processing card and Cancel

While a job runs, the Model page shows a processing card with its step and progress. The builder
can cancel it. Cancel ends the worker and every program it started. A failed job shows what went
wrong and a **Try again** button.

Jobs wait in two lanes. Quick jobs, such as the scan, run at once. Heavy jobs, such as the full
read that comes later, run one at a time, so two big files never fill the computer's memory
together.

## Where results are kept

| What | Where |
|---|---|
| The parts tree | `<module>/cache/revNN/r1/tree.json` in the workspace |
| A running job's request, log and result | The local cache's `jobs` folder on the builder's computer, removed when the job ends |
| This computer's copy of each STEP file | The local cache, by the file's SHA-256 |

`r1` is the recipe number. A newer Kinemate that makes the files differently writes into `r2`
beside it, so two Kinemate versions on one team never mix their files. Every cache file also names
the STEP file's SHA-256, and a file that doesn't match its revision is ignored and made again.

Everything in `cache/` can be made again from the STEP file, so it is safe to delete.
