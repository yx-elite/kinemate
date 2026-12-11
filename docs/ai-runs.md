# AI runs

For contributors. How Claude looks at a machine in an AI run. What the run is for, and how the
screens show it, comes later in Milestone 4.

## The tool box

Claude never reads a STEP file. It looks at a module through the **tool box**
(`apps/toolbox`), an MCP server that answers from the module's part list: `tree.json` and
`parts.json` from the workspace cache (see [formats.md](formats.md)). Claude Code starts it for
one run, as `python -m kinemate_toolbox <run folder>`, and it is the only MCP server of that run.

- **The run folder** holds `request.json` (the `ToolboxRequest` shape in `packages/schema`): full
  paths to `tree.json` and `parts.json`, which axis of the drawing is up, and where questions and
  the proposal will go. Paths never travel as command arguments, as for the worker.
- **Fast to start.** It reads the part list on the first tool call, not when it starts, so Claude
  Code connects in under half a second even for a big machine. A part list of 9,000 parts takes
  about 0.1 s to read.
- **It only reads.** Every tool is marked read-only, and none writes a file.

## The tools

| Tool | What it answers |
| --- | --- |
| `overview()` | The machine at a glance: name, which axis is up, size and centre, how many assemblies and parts, its top assemblies and the parts with the most copies |
| `list_children(path)` | What is inside one assembly |
| `search_parts(text)` | Parts and assemblies whose name holds a word, any case, such as "cylinder" or "stopper" |
| `parts_in_region(low, high)` | Parts whose centre lies in a box in space |
| `part_info(path)` | Everything known about one part or assembly (below) |

Lengths are mm in the drawing's own axes. A path names a part from the top assembly down, as in
the parts tree, such as `Line/Conveyor:1/Leg 870:3`.

**One row per different part.** The lists group copies of one part or sub-assembly into one row,
with how many copies there are, up to five of their paths, and the size and centre of the first.

**Short answers.** A list stops at about 20,000 characters, about 5,000 tokens, and ends with
"and 1,830 more, narrow your search". A count of rows would say little: paths in a deep tree are
long, and 200 rows of a real line came to 200,000 characters.

**Plain errors.** A path that isn't in the part list, a word that is empty or a box with its
corners the wrong way round comes back as an error Claude can read and fix, such as "No part or
assembly has the path '…'. Copy a path from overview, list_children or search_parts."

## What `part_info` works out

Besides where a part sits in the tree and its copies, `part_info` gives the shape facts that help
Claude tell what moves. All come from `parts.json`, so the worker measures nothing extra:

- **Long:** its longest side is at least 1.5 times its next side.
- **Round:** for a long part, whether its cross-section looks round rather than square. A round
  section and a square one hold their volume differently around the long axis, so the smallest
  of the three moments tells them apart, also for a hollow tube.
- **Its main centre line:** through its centre of volume, along the longest side of its own box,
  turned as the part is placed.
- **Parts on the same line:** other parts whose centre sits on that line, within the length of
  both, such as a rod in its barrel or a roller on its rod. Each comes with its distance along
  the line, so Claude sees which end it is on.
