# kinemate-test-machines

Machines built from code, for Kinemate's public tests. Real customer STEP files never go
in this repository, so tests use these instead. Because the code builds each machine, its
truth file says exactly what moves, which way and how far.

## Make one

```bash
uv run kinemate-make-test-machine conveyor
uv run kinemate-make-test-machine line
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

## Score a proposal

```bash
uv run kinemate-score proposal.json .cache/test-machines/test-conveyor.truth.json
```

Compares an AI proposal for the conveyor with its truth file and prints 12 points: belts,
stations, slides, drive pulleys and pallets, each right or wrong with why. Add `--json` for the
points as JSON. It exits 0 only at 12/12. See "Real runs and the score" in
[docs/ai-runs.md](../../docs/ai-runs.md) for the rules.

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
