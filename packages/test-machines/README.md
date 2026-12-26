# kinemate-test-machines

Machines built from code, for Kinemate's public tests. Real customer STEP files never go
in this repository, so tests use these instead. Because the code builds each machine, its
truth file says exactly what moves, which way and how far.

## Make one

```bash
uv run kinemate-make-test-machine conveyor
uv run kinemate-make-test-machine cell
uv run kinemate-make-test-machine cell-rev02
uv run kinemate-make-test-machine line
uv run kinemate-make-test-machine linkage
```

This writes two files to `.cache/test-machines/` (gitignored):

- `test-conveyor.step`: a STEP AP214 assembly with names, placements and colours.
- `test-conveyor.truth.json`: the answer key: layers, stations, moving groups, motions,
  pallets and fasteners.

Never commit them. Tests build them when they need them, in about half a second.

## The conveyor

A two-layer pallet conveyor, 3,000 mm long. Y is up and it runs along X. Every size and
name is invented.

- The top layer carries pallets towards -X past three stations. Each station has a roller
  stopper. Stopper 2 is modelled raised and the others lowered (25 mm stroke).
- The last station has a pop-up lift, modelled fully extended (80 mm stroke). It meets the
  pallet after 10 mm, so the pallet sits 70 mm up.
- The bottom layer returns pallets towards +X. It reuses the top layer's belt module,
  turned 180 degrees, so each motor sits at the end its belt runs towards.
- Repeated parts are instances: six pallets and over 200 screws, washers and nuts.
- Colours are set per part, and per face on the motor covers.

Builds have the same content every time, but not the same bytes: OpenCascade writes its
colour records in a different order on each run. Tests compare what a STEP reader sees.

## The linkages

Three small linkages, each its own module, for testing pins: groups a pin joins so they move
together. Z is up, and every turn is about Z. `uv run kinemate-make-test-machine linkage`
writes a STEP file and a truth file for each:

- **Swing cylinder** (`test-swing-cylinder`). A cylinder on a swivel flange pushes a lever. The
  rod runs out 80 mm along the body; the body swings about its pivot pin with its flange, valve
  and switch; the rod end is pinned to the lever, which turns about its shaft, about 84 degrees.
- **Crank slider** (`test-crank-slider`). A 50 mm crank that spins drives a piston 100 mm along a
  rail through a 150 mm connecting rod.
- **Four-bar** (`test-four-bar`). A 60 mm crank turns a 200 mm coupler that rocks a 160 mm rocker
  between ground pivots 200 mm apart.

- **Built-in mount** (`test-cylinder-built-in`) and **own bracket** (`test-cylinder-bracket`). The
  same swing cylinder as a customer draws it: every part has a drawing number, never a catalog
  name. In the first the rear eye is part of the barrel; in the second it is on a rear plate made
  in-house and screwed onto the barrel. A fixed clevis bracket on the base plate holds the pin.

Each truth file names the moving groups, the pin's point and its driver, and `eitherSide` the
round pins on a joint's axis, which look the same on either side of it. `kinemate-score` can't
score them yet.

## The cell

A small pick-and-place assembly cell, so Kinora is tested on a machine that is not a
conveyor. Z is up, the other case from the conveyor. Every size and name is invented.
`uv run kinemate-make-test-machine cell` writes `test-cell.step` and `test-cell.truth.json`.

What moves:

- **Index table.** Turns 90 degrees a cycle about Z, through its centre. Four fixtures, 90
  degrees apart. Three housings sit in three of them. The fourth, at the unload position, is
  empty.
- **Gantry.** A carriage slides 300 mm along X, from over the infeed nest to over the load
  position. It is drawn 100 mm along. A lift on the carriage slides 100 mm up and down, drawn
  up. Two jaws on the lift close 6 mm each toward each other, drawn open.
- **Swing clamp.** An arm turns 90 degrees about a post beside the load position. It is drawn
  closed on the housing there.
- **Pusher.** A cylinder on the table's fixed centre plate, with an 80 mm stroke. Its plate
  meets the part after 20 mm, then pushes it off the unload fixture.
- **Outfeed lift.** A carriage on a fixed guide column slides 150 mm up and down, drawn up. It
  carries a short belt section: frame, two pulleys, a belt and a motor. The belt runs along -Y,
  and its drive pulley at the motor end turns.

What is carried: each housing, and one cap that rests in a fixed infeed nest. In one cycle the
gripper takes the cap and presses it onto the housing at the load position. The table indexes,
the pusher pushes that housing onto the outfeed belt, the lift lowers, and the belt runs the part
out. What never moves: the base plate, the gantry frame, the nest, the cylinder bodies, the guide
column and a guard. Each cylinder has a body that stays and a rod that moves.

### Its second revision

`uv run kinemate-make-test-machine cell-rev02` writes the same cell after a designer's changes, as
`test-cell-rev02.step`, for testing how Kinemate finds each part again. The changes:

- **Moved.** The infeed nest and the cap in it are 30 mm further out. The swing clamp is drawn open,
  so its arm and its pad are turned about the post.
- **New size.** The lift plate is 10 mm taller, with the same name.
- **New size in the name.** The gantry beam is 900 mm long, not 850, and its name says so.
- **Another sub-assembly.** The gripper jaws are in the lift now, in the same places.
- **New name.** The guard is called "Rear Guard", and the machine's name ends in "rev02".
- **Removed and added.** A carriage bracket is gone. A part sensor is new.
- **Other copy numbers.** The three housings were put in in another order.

`test-cell-rev02.truth.json` gives the new path of every part and sub-assembly of the first cell, and
what changed. It says nothing of motion: that is in the first cell's truth file.

## Score a proposal

```bash
uv run kinemate-score proposal.json .cache/test-machines/test-conveyor.truth.json
```

Compares an AI proposal for the conveyor with its truth file and prints 12 points: belts,
stations, slides, drive pulleys and pallets, each right or wrong with why. Add `--json` for the
points as JSON. It exits 0 only when every point is right. See "Real runs and the score" in
[docs/ai-runs.md](../../docs/ai-runs.md) for the rules.

Give it the cell's truth file and it prints the cell's 19 points instead:

- Each of the 9 movers: the table, carriage, lift, both jaws, clamp, pusher, outfeed lift and the
  belt's drive pulley. Right when one group moves exactly those parts (fasteners may come along
  or stay), along or about the right axis, and reaches the same places within 5 mm or 5 degrees.
  The belt section moves with the outfeed lift: its parts may be in the lift's group, in a belt
  mounted on the lift, or in a mover mounted on the lift, such as an idler pulley found as a turn
  of its own.
- 3 mounts: the lift on the carriage, both jaws on the lift, the drive pulley on the outfeed
  lift.
- The belt: found with its way and its top within 30 mm, no other belt, and mounted on the
  outfeed lift.
- Each housing and the cap is its own carried group, and each starts on the right holder: a
  housing on the table, the cap on the ground.
- The pusher carries its part from where it meets it (within 2 mm), and pushes, not lifts.
- The 4 places where things stop each have a station within 30 mm, seen from above.

Outside the points, the cycle must move every mover, pass the cap to the gripper and then to its
housing, push the part, pass it to the outfeed belt, and after that move the lift and run the belt,
in either order: the drawing doesn't tell which comes first.

## The line

A line that holds two modules, for testing how Kinemate finds a module inside a line.
`uv run kinemate-make-test-machine line` writes:

- `test-line-conveyor.step`: the conveyor above, as its own module.
- `test-line-station.step`: a small pick-and-place station, as its own module. Its arm reaches
  to one side only, so it differs from its mirror image.
- `test-line.step`: the line, written in inches. It holds a floor beam, the conveyor twice and
  the station twice.
- `test-line.truth.json`: where each copy sits, and what differs.

What the line tests:

- **Renamed.** Every sub-assembly has another name in the line, such as `Infeed Belt`.
- **Turned.** The second conveyor is turned 90 degrees.
- **Changed.** The second conveyor's cable tray is 50 mm longer.
- **Mirrored.** The second station is a mirror image, built from mirrored solids, as design
  programs save a mirrored part.
- **Other units.** The line is in inches and the modules in millimetres.
- **Parts in no module.** The floor beam belongs to neither module.
