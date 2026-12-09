# kinemate-worker

Reads STEP files for Kinemate, with OpenCascade. The web app runs it for each job: the parts
tree, then the part list and the raw 3D file (GLB), which the pack program in `packages/geometry`
turns into the model the browser shows. See [docs/worker.md](../../docs/worker.md).

## Find a module inside a line

```bash
uv run kinemate-find-module <module.step> <line.step>
```

It prints where each copy of the module sits in the line, as JSON: the shift and turn, whether
the copy is a mirror image, and which module parts are not in their place.

It only compares shapes. People rename parts and files, and a revision is often part of the name,
so names are never used. Each part gets a fingerprint that stays the same wherever the part sits
and however it is turned: its volume, its surface area, and how its volume spreads around its
three main axes. Two parts match when all of these agree within 0.5%.

To find a copy, it puts three uncommon module parts on three same-shaped line parts, works out
the placement that does this, and counts how many other module parts land on a same-shaped part
within 1 mm. The placement that puts the most parts in place wins. It needs at least half of
the module's parts, and it repeats until no more copies are found.

A part that is not in its place was changed, moved or removed in the line. A copy that is edited
in the line, such as a shorter conveyor, is still found by the parts that stayed put.

Test it with `uv run pytest apps/worker`, which builds the `line` test machine.
