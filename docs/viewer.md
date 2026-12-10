# The 3D view

How the 3D view in `packages/viewer` works, and how fast it is. Which way is up and which units
each file uses is in [formats.md](formats.md).

## How it draws

- The scene is the workspace's own frame: Z is up, and lengths are in metres. A module drawn with
  Y up is turned once, at its root.
- It draws only when something changed: a turn, a zoom, a resize, a new model. A model that stands
  still costs nothing.
- Repeated parts are drawn as copies of one shape, so 200 screws are one drawing.
- Shaders are built beside the page before the model is first drawn, so the page doesn't stop
  for them.

## The frame-rate counter

**Display → Show frame rate** on the Model page shows a small counter, for you only:

```
60 fps · 260 draws · 2,530,086 triangles
```

- **fps**: pictures a second over the last half second. It says "still" while the model doesn't
  move, because then nothing is drawn.
- **draws**: orders to the graphics chip for one picture, shadows included. Fewer is faster.
- **triangles**: what one picture holds, shadows included.

## How fast it is

Measured with `pnpm e2e:local` (`apps/web/e2e/viewer-speed-local.spec.ts`), in a test browser
that uses the computer's own graphics chip. Run it again after any change to the 3D view. CI
never runs it: its computers draw 3D on the processor, where a frame rate says nothing.

Baseline on 2026-12-10, before any Milestone 3 speed work. Apple M4, a 1440 × 900 window, one run
each.

| File | Shown after clicking Model | Longest task while opening | Turning | Zooming | One picture |
|---|---|---|---|---|---|
| Test conveyor | 312 ms | 56 ms | 60 fps | 60 fps | 51 draws, 103,130 triangles |
| Real conveyor, 54 MB STEP | 405 ms | 61 ms | 60 fps | 60 fps | 260 draws, 2,530,086 triangles |
| Sample, 546 MB STEP | 491 ms | 90 ms | 60 fps | 60 fps | 266 draws, 25,300,842 triangles |

How to read these numbers:

- **60 fps is the ceiling, not the speed.** The test browser offers 60 frames a second, and the
  view used every one. The numbers don't show how much room is left. That needs the time one
  picture takes on the graphics chip, which is not measured yet.
- **The longest task is about the page, not the picture.** It counts the time the page itself
  couldn't answer a click. Work the graphics chip does for the first picture isn't in it.
- **This is a strong computer.** A weak one, or one without a graphics chip, is not covered here.
  The browser tests on CI cover "the page doesn't freeze" there.
- The 546 MB sample is the real conveyor ten times over, so its draws stay near 260 while its
  triangles grow tenfold.

## Without a graphics chip

Some computers draw 3D on the processor: a virtual machine, a remote desktop, a PC with a broken
driver, and every CI computer. There the page itself waits for each picture, so a slow picture
is a frozen page.

Measured on 2026-12-10 in the test browser's software graphics, same Mac, same window, one run
each, so only large differences count.

| File | Shown after | Longest freeze while opening | Turning | Longest freeze while turning |
|---|---|---|---|---|
| Test conveyor (103,130 triangles a picture) | 2.6 s | 1.1 s | 20 fps | 0.1 s |
| Real conveyor, 54 MB (2,530,086 triangles a picture) | 5.3 s | 2.3 s | 1 to 3 fps | 1.2 to 2.2 s |

What makes the real conveyor's picture cheaper there, each tried once on the Model page:

| Change | Triangles a picture | Turning |
|---|---|---|
| As it is | 2,530,086 | 1 fps |
| Half the pixels | 2,530,086 | 1 fps |
| No shadow (the shadow draws every part a second time) | 1,265,666 | 1 fps |
| No smoothing of edges | 2,530,086 | 3 fps |
| The far model in place of the full one | 484,068 | 2 to 3 fps |
| Far model, no shadow | 242,151 | 3 fps |
| Far model, no shadow, no smoothing | 242,151 | 9 fps |

So without a chip the time goes into the number of triangles, not the number of pixels: halving
the pixels changed nothing, and every cut in triangles helped. Even the cheapest picture is too
slow to turn smoothly, so while the model moves the view must draw fewer parts, not just cheaper
ones.
