# Design

On the Design page Kinora makes a machine from words: first how it works, then its layout, then every part with its drawing. It is a
trial, and it is **off**. Start the app with `KINEMATE_MAKE=1` to turn it on:

```
KINEMATE_MAKE=1 pnpm dev
```

Without it nothing of Design shows: no button, no menu row and no page. Its addresses lead back to the module, its routes answer that there
is no such page, and none of its programs start. `apps/web/src/server/make-is-on.ts` is the one place that looks. A module made in
Design is a normal module for every other page, also where Design is off.

It runs on macOS only so far, and only with your own Claude Code, whichever AI the rest of the app uses. The desktop app has no Design: its
Python holds the worker and the tool box only.

## Where things are

- `packages/make` (`@kinemate/make`): the plan, the rules and the sums, and the talk with Kinora. The pages use its sums, so a size you pull shows at once. The talk (`/session` and
  `/change`) starts programs, so only the helper uses it.
- `apps/maker` (`kinemate-maker`): the Python side. It makes the shapes, checks the finished machine and draws the parts.
- `apps/dwg`: a small Rust program that writes a drawing as DWG. It is optional. See its `NOTICE.md`.
- `packages/ai/src/claude/making.ts`: one run of Claude Code with only Design's own tools and, where it helps, the web.
- `packages/schema/src/concept.ts`, `make.ts`, `make-state.ts` and `make-change.ts`: the shapes of the plan and of what the page reads.
- `packages/viewer/src/make-*.ts`: its 3D view, the drawing that folds into it and the replay.
- `apps/web/src/components/make` and `apps/web/src/server/make.ts`: its pages and the helper's side of them.

## How a machine is made

1. **Concept.** Kinora sketches one or more ideas as a mechanism of lines and joints. A program moves each one through its cycle and says what is
   blocked, what would fall and how strong each drive must be.
2. **Layout.** She writes the plan: blocks, sizes, what stands on what and what moves. You approve it, or say what to change.
3. **Details.** She adds the real parts, screws, pins, welds, fits and tolerances.
4. **Build.** Programs make the shapes, check them and draw them. What is wrong goes back to Kinora, a few times at most. What is left
   stands in Plan › Checks.
5. The machine is saved as the module's next STEP file, with its motion as a draft. **Open Motion** leads there, and **Open Design** back.

With **Ask first** she waits for you after each step. With **Auto** she goes on by herself.

**The plan is data, never code.** `resolvePlan` works out every place and size from it. The usual parts come from our own kit, made by
program. Only a shape the kit can't make is a small program Kinora writes, and that runs in the locked box.

**Two kinds of rules.** What can't work is always refused, such as parts that stand in each other or a screw with no thread. What is only usual,
such as rounded edges, is a default: Kinora may leave it with a reason, and the reason shows under "Chosen on purpose" (`CHOICE_RULES`).

## The locked box

A program Kinora wrote runs only inside the sandbox of macOS: no network, no files but Python's own, no writing, no new programs, no look at
what else runs, and limits for time, memory and disk. Its shape comes out through one open file with no name, so there is no link to follow.
A second box reads that shape first and writes it anew, because a broken one can end the program that reads it. When the program that watches
a box ends, in whatever way, a small guard (`guard.py`) ends what runs in it. Before the first one, `prove` tries to break out in every way the
walls are there for. If one way works, nothing runs. On a system with no such box nothing runs either, and there is no switch to go without it.
See `apps/maker/src/kinemate_maker/box.py`.

## How a drawing stands on the page

The sketch of Concept and the drawing of Layout share one set of sums (`packages/make/src/room.ts`): as big as the free part of the stage lets them be, in
its middle, with the same clear air on all four sides. Sizes, numbers, signs, the floor and the names of the views count as part of the drawing.

- In a sketch anything round is one of a body's `rounds`, never corners of a line. Ideas made before that wrote a circle as corners. A closed, flat,
  regular figure of 8 or more corners is drawn as the circle it stands for (`concept/rings.ts`), and nothing else is.
- The sheet under a drawing is the floor grid, with squares of 2 and 5 in between, so the ones you notice stay about 40 to 80 pixels wide at any zoom.
  It changes softly into the usual floor grid as the drawing folds into 3D.

## When you change a size

A change needs no AI. The new shapes show in 3D first. The checks, the drawings and the STEP file follow beside it, and you can go on at once. Until
they are there, **Export**, **Open Motion** and the drawings are off and say why, so an old number is never shown as a new one (`behind` in
the page's state). A newer change stops the work of the one before.

If the window closes meanwhile, the page says **Drawings are out of date.** and goes on by itself when you come back.

Undo and Redo take back one change at a time, with the keys of the Motion page. They stand beside the module's name, as there. **Reset sizes** goes back to the sizes Kinora designed, as one step.

**Weights come from one table.** `materials.ts` in `packages/make` knows the density of a material by its name, for the sums, the parts list and
the drawings. Only a part with no material is weighed by its colour. A material it doesn't know is a fault in Plan › Checks, and its weight is
"unknown".

**How closely clashes are looked for.** Between two looks no part moves farther than 5 mm, so a thin post is not passed through (`closeMoments` in
`pose.ts`). A cycle with very long ways, such as a crank that turns 36 times, has at most 400 looks, which are then farther apart. Plan › Checks says
how far. The first check takes 2 to 6 s longer than with few looks. A pair that was measured before is not measured again.

## Bought parts

`packages/make/src/catalogue` has one data file for each maker or standard: order codes and main sizes, each with the page they come from. We draw every
shape ourselves. Never add a maker's CAD file, picture or text. A size a maker doesn't give is our own, and its entry says so.

## Change a machine from a STEP file

**Change design** is for a machine that was not made in Design. You say what is different, such as a wider product. Kinora finds the smallest change,
and programs check it on the exact shapes through the cycle. The result is the module's next STEP file.

## Files

Everything of a design is in the module's `make` folder: `make.json` (the plan and the chat), `story.json` (for the replay), `made.json` (what each
part was made from), and the parts, the drawings and the STEP file. A change to a given machine is in `make/change`, in `change.json`.

- These four files have a `format`, as every file of a module, and the same rules (see "Raise a format" in [Workspace files](workspace-files.md)).
  One from before they had a format still opens, and gets one with the next save.
- Each is written whole or not at all (`DesignFiles` in `packages/make/src/files.ts`). When a save fails, the page says why until one goes well.
  A damaged file doesn't shut the page: you can start again, and the old file stays as `make.damaged.json`.
- What a Python program makes, it makes in a folder on this computer. The files go to the module once it is done.
- **The lock is asked right before every write.** A talk in the helper's memory belongs to one turn of building (`design-talks.ts` in
  `apps/web/src/server`). When building ends, someone takes over or the module is deleted, Kinora stops and the talk ends. The next one is read
  from the disk again.
- While Kinora works, a second message is refused and stays in its box.

## Not done yet

- The names of the checks are translated. What the programs say about a machine, such as a fault or a sum, is in English.
- Screws' strength, fatigue, tubes and cables are not checked. Plan › Checks says so beside each check.
- The 3D view shows no weld bead. The drawing has the weld symbols.

## Tests

`pnpm exec vitest run packages/make` and `uv run pytest apps/maker` need no AI. The browser tests are tagged `@design` and start a helper of their
own with Design on. Tests that need the box or the DWG program are left out where there is none.
