# File formats

Kinemate turns one STEP file into several other files. Each has one job. This page lists them,
shows how one becomes the next, and says which units and which way up each one uses.

For what each step does and how long it takes, see [geometry.md](geometry.md). For where every file
sits on disk, see [workspace-files.md](workspace-files.md).

## The flow

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="diagrams/formats-flow.dark.svg">
  <img src="diagrams/formats-flow.light.svg" alt="How Kinemate turns one STEP file into eight files in four formats: a scan of the STEP text writes tree.json for the parts tree in the browser; processing reads model.step in full with OpenCascade and saves the fast reopen copy reopen-r1.xbf; its shapes are measured into parts.json for the AI tool box and made into triangles in raw.glb; the pack step turns raw.glb into the model folder with model.glb, model-far.glb and model.json, which the 3D view in the browser opens">
</picture>

A file too big for this computer's memory takes one more step first: the worker cuts it into
smaller STEP files, `pieces/<key>.step`, and processes each one the same way. The pack step joins
their raw 3D files into one model. See [geometry.md](geometry.md#piece-by-piece).

## The formats

| File | Format | What it holds | Who reads it | Where it lives |
|---|---|---|---|---|
| `model.step` | STEP (ISO 10303), text | The exact shapes from the design program, with names, colours and the assembly tree | The worker | The workspace, shared |
| `tree.json` | JSON | Every part's path, name and design, read from the STEP text without building any shape | The parts tree on the Model page | The workspace cache, shared |
| `reopen-r1.xbf` | XBF, OpenCascade's own binary format | The same exact shapes, names, colours and tree as the STEP, in the form OpenCascade loads fastest | The worker, the next time it processes the same file | This computer only |
| `parts.json` | JSON | Every placed part with where it sits and its box, and each different shape measured once: volume, area, moments, colour and whether it is a fastener | The AI tool box, the part counts on screen and the fasteners the 3D view hides | The workspace cache, shared |
| `raw.glb` | glTF binary | The triangles as OpenCascade's glTF writer makes them: one mesh per placed part, not shared and not compressed | The pack program only | The job folder on this computer, deleted after the job |
| `model.glb` | glTF binary, compressed | The model to look at. Identical meshes are stored once, copies of one design are drawn together, and the data is compressed | The 3D view in the browser | The workspace cache, shared |
| `model-far.glb` | glTF binary, compressed | The same parts in the same order, simplified to stay within 3 mm | The 3D view, for a fast first look and for parts far away | The workspace cache, shared |
| `model.json` | JSON | The sizes of the two 3D files, the counts, how long each step took, the peak memory and any warnings | The revision row and the Model page | The workspace cache, shared |

## Exact shapes and triangles

There are two kinds of 3D data here, and they can't replace each other.

- **Exact shapes** (STEP and XBF). A cylinder is stored as a cylinder, with its true radius and
  axis. This is what a design program works with. Kinemate measures from it and can find facts such
  as "this hole is round and 8 mm wide", which the AI needs to propose what moves. A browser can't
  draw it.
- **Triangles** (glTF). Every surface is cut into small flat triangles. A graphics card draws these
  fast, so this is what the browser shows. The true radius of a hole is gone: it is now a ring of
  short straight edges.

That is why Kinemate keeps both: exact shapes for measuring and for the AI, triangles for looking.

## What glTF and GLB are

glTF is the open standard for 3D files that are made to be drawn, from the Khronos Group. People
call it "the JPEG of 3D": small, quick to load, and every browser 3D library and most 3D programs
read it. It stores triangles, colours and materials, and a tree of nodes that says where each mesh
sits.

A glTF model can be several files (a `.gltf` text file, a `.bin` file of numbers and pictures). GLB
is the same thing packed into one binary file, which is easier to copy and to send. Kinemate always
writes GLB, and every GLB it makes holds everything it draws. One that points at other files is
refused.

`model.glb` uses three glTF extensions, all standard:

- `EXT_mesh_gpu_instancing`: draws every copy of one design in one go.
- `EXT_meshopt_compression`: makes the file several times smaller.
- `KHR_mesh_quantization`: stores positions in fewer bytes.

Each drawn part carries its path from the parts tree in the node's `extras`, so the 3D view always
knows which part you point at.

## Units and which way is up

| Where | Units | Axes |
|---|---|---|
| The STEP file | Whatever the design program wrote: mm, inches or metres. The file says which. | X, Y and Z as drawn. The file doesn't say which one is up. |
| `parts.json`, and every number on screen | Millimetres, always | The same X, Y and Z as the STEP file |
| `raw.glb`, `model.glb`, `model-far.glb` | Metres, as the glTF standard requires | The same X, Y and Z as the STEP file |

So an engineer reads millimetres, the same numbers as in the design program, and the 3D files hold
metres, as every glTF program expects. Kinemate changes the size when it writes the 3D file. It
doesn't turn the model: the files keep the axes of the drawing.

**Z is up in every workspace.** The 3D view is the workspace's own frame: Z up, metres. A module
whose drawing has Y up is turned once, at its root, when it is shown. The shapes and the files are
never rewritten.

A STEP file doesn't say which axis is up, but its header names the design program that wrote it,
and each program has a usual one. Kinemate saves that name in `revision.json` at import and
guesses from it: Y for Autodesk Inventor, SolidWorks and Creo, Z for every other program and for a
file that names none. When the guess is wrong, the builder picks the axis in the **Placement**
menu on the Model page. That choice is saved in the module's `placement.json` and wins from then
on. Anyone else can switch it for their own view, and it is never saved. The same menu turns the
machine so that its front faces the front, and sets the floor's height: see
[viewer.md](viewer.md#placement).

## Planned

These are decided for later milestones and not built yet.

- A 3D file exported for another program gets the upright turn written into its root, so it is
  the right way up in any glTF program too.
- OpenUSD modules, such as SimReady assets. A USD file says its own up axis and unit size, so
  Kinemate reads both and places the module in the same frame as the STEP modules.
- The 3D view loads `model-far.glb` first, then swaps in `model.glb`.
