# AI runs

For contributors. How Claude looks at a machine in an AI run, asks the engineer and hands in a
proposal of what moves. How the helper starts the run, and how the screens show it, comes later in
Milestone 4.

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
- **Files, never a port.** The tool box and the helper talk only through files in the run
  folder, so no port is opened and it works the same on macOS and Windows.

## The tools

| Tool | What it answers |
| --- | --- |
| `overview()` | The machine at a glance: name, which axis is up, size and centre, how many assemblies and parts, its top assemblies and the parts with the most copies |
| `list_children(path)` | What is inside one assembly |
| `search_parts(text)` | Parts and assemblies whose name holds a word, any case, such as "cylinder" or "stopper" |
| `parts_in_region(low, high)` | Parts whose centre lies in a box in space |
| `part_info(path)` | Everything known about one part or assembly (below) |
| `ask_engineer(question, options)` | Asks the engineer a question the part list can't settle, and waits for the answer |
| `submit_proposal(proposal)` | Hands in what moves and a first draft of the cycle (below) |

The first five only read, and are marked so. Lengths are mm in the drawing's own axes. A path names a part from the top assembly down, as in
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

## Asking the engineer

`ask_engineer` writes `q1.question.json` into the questions folder (the `ToolboxQuestion` shape)
and waits for `q1.answer.json` (`ToolboxAnswer`), which the helper writes once the engineer
answers. Write the answer in one step, as `write_json` does, so the tool box never reads half a
file. When the engineer says to guess, or no answer comes within `answerWithin` seconds (30
minutes), Claude gets "No answer. Go with your best evidence and say how sure you are."

## Handing in a proposal

`submit_proposal` takes the `Proposal` shape from `packages/schema`, which Claude sees in full as
the tool's input. Before it writes `proposal.json` into the run folder, it checks three things:

1. **The shape,** against the JSON Schema copy, and that no direction is zero, the one check
   JSON Schema can't write. A proposal that fits none of a few kinds, such as a step that is a
   "move" or a "run", is judged by the kind it names, so the message points at the real mistake.
2. **What fits together,** with `proposal_problems`: the same checks as `proposalProblems` in
   `packages/schema`, in the same words. Both test suites run the cases in
   `packages/schema/test/proposal-problems.json`, so the two can't drift apart.
3. **Every path** is in the part list.

A wrong proposal comes back as an error that lists up to ten problems, and nothing is written.
Claude fixes them and hands in again. A later good proposal replaces the earlier one.

## If the app closes mid-run

Claude Code keeps running when the program that started it dies, so a closed or crashed app
would leave it running and spending. Every second the helper writes Claude Code's process number
into `beat` in the run folder. The tool box watches it, and once it is more than 5 seconds old, or
never came, it ends that process, then itself. It doesn't simply end its parent: on Windows that is
the `.venv` launcher that started the tool box's Python, not Claude Code.
