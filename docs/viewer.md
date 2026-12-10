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
- The Model page shows `model-far.glb` first, the simpler copy. Then `model.glb` takes its place
  with the camera where you left it. The preview's `data-detail` says which one is on the stage.
- On a computer without a graphics chip the picture is the plain one: no shadow, no smoothing of
  edges and no reflections of the room. A model of more than 250,000 triangles also stays on its
  simpler copy there. Why is under "Without a graphics chip" below.

## Light and materials

- **Automatic materials.** A STEP file gives a part a colour and nothing else. The view reads the
  colour as a clue (`packages/viewer/src/materials.ts`): a grey is bare metal, a real colour is
  paint, black is rubber and white is plastic. Nothing is written into the 3D files, so a better
  rule later needs no new processing.
- **The light** is saved as `light` in the module's `look.json`, by the builder. Every setting is
  optional: what is absent is Kinemate's own (`LIGHT_DEFAULTS` and `litBy` in `packages/schema`).
  - `scene`: the room around the machine. It lights the machine and shows in shiny surfaces.
    "studio" is built from code. The other five are free photos (CC0, from Poly Haven) that come
    with the app in `@pmndrs/assets`. Each loads only when it is picked, and nothing is fetched
    from the internet. The page behind the model stays the stage: a scene is not a backdrop yet.
  - `sun`: where the sun stands, as one of four ready-made places. `sunDirection` and `sunHeight`
    set it by hand and win over the ready-made place.
  - `brightness`, `sunStrength`, `sunColour`, `shadowSoftness`, `reflections`, `fill`, `tone`.
- The plain picture, for a computer without a graphics chip, has no scene and no metal: metal with
  nothing to reflect shows black. Sun, fill, brightness and tone work there too.

## The Look page

**Look** in a module's pages opens the settings for how the machine shows, beside the machine:
one tab each for the light, the background and the quality. It is the Model page's own stage
(`/model?view=look`), so going from one to the other never loads the model again.

- The ready-made choices come first: six scenes, four places for the sun, and one slider for
  brightness. Everything else is folded under **Advanced**.
- In the window that builds, each change is saved for everyone 0.4 s after the last one, so a
  slider you drag saves once. The chip at the top says "Saving" and then "Saved".
- Anyone else can try a light. A banner says "Trying a look. Only the builder can save it", and
  **Reset** brings back the saved light. Nothing is written.
- **Reset light** takes every choice back, so the machine shows in Kinemate's own light.
- The small preview on the module's Overview shows the machine in the saved light and on the
  saved background too. It keeps Kinemate's own quality.
- The model is framed in the space the panel leaves free. On a phone the panel is a drawer.
- The panel is 320 px wide on every tab. Drag its left edge to make it wider, up to 480 px; a
  double-click sets it back. Your browser remembers the width.
- A choice of a few, such as the sun, fills the panel's width. Every word gets the same room
  around it, so the gaps between the words match.

### Background

The **Background** tab chooses what shows behind the machine. It is saved in `look.json` under
`background`, like the light.

| Choice | What shows |
| --- | --- |
| Default | The page's own stage. It follows the light or dark theme. |
| Studio, Grey studio, Dark studio | A stage with one soft pool of light, up and left of the middle. |
| Mist, Dawn, Mint, Sky | A soft gradient. |
| Scene | The scene chosen under Light, out of focus. The 3D view draws it. |
| Custom | A colour of your own. It is kept while another choice shows. |

- The 3D canvas is see-through, so every choice but Scene is plain CSS behind it
  (`backdropOf` in `components/look/backdrop.ts`). The colours are the `backdrops` tokens in
  `@kinemate/design`.
- A studio, a gradient and a custom colour look the same in both themes, because the builder
  picks them for everyone. The floor grid and the selection mark follow the background, not the
  theme: light lines on a dark background, dark lines on a light one. A custom colour counts as
  dark below a brightness of 0.45.
- Without a graphics chip there is no scene, so Scene shows the page's own stage.

### Quality

The **Quality** tab says how fine the picture is drawn. It is saved in `look.json` like the light.

| Level | Sharpness | Shadow detail |
| --- | --- | --- |
| Standard | 0.75× | 1024 |
| High | 1× | 2048 |
| Ultra | 1.5× | 4096 |

- **Sharpness** is how many pixels are drawn for each pixel of your screen, along one side. A
  screen that has more than 2 pixels for each CSS pixel counts as 2. **Shadow detail** is how many
  pixels wide the picture is that the shadow is drawn from. Both are under **Advanced**, to set by
  hand. Choosing a level takes a value set by hand back.
- **Automatic**, the choice of a module nobody changed, starts at High. When turning the model
  stays below 27 pictures a second for a second and a half, it steps down to Standard, once, and
  the tab says so. A file that is loading doesn't count. It never steps back up by itself: choose
  a level again, or open the page again. The 27 (clear of a 30 Hz screen) and the second and a half are a first guess, not
  measured on slow computers yet (`packages/viewer/src/pace.ts`).
- **Shadow on the floor** shows or hides the machine's shadow on the floor.
- **Floor grid** is the same switch as in the Display menu. It is yours, not part of the saved
  quality.
- In a browser that draws without a graphics chip the tab says so. There the picture has no
  shadow and no reflections, and it never steps down.
- **Reset quality** takes every choice back.

## Selecting a part

On the Model page a click on the machine selects the part under the pointer, and a click on a row
of the parts tree selects that part or sub-assembly. Both show the same selection.

- The 3D view marks the selected part with a tint: the page's ink on a light page, lime on a dark
  one. A sub-assembly marks every part inside it.
- The tree opens the rows above the selected part, scrolls to its row and raises it. The arrow
  before a row opens and closes it; the row itself selects.
- A card on the right says what is selected: its name, whether it is a part or a sub-assembly of
  how many parts, how many copies of its design the machine has, and what it sits inside.
- **Escape**, the card's close button, or a click beside the machine selects nothing. A drag turns
  the model and never selects.
- The address carries the selection as `?part=<path>`, so a copied link opens with the same part
  selected. A path the revision doesn't have shows a card that says so.

How it works: the model file names the part of every drawn piece (`extras.part`, and
`extras.paths` for a shape drawn many times, see [geometry.md](geometry.md)), and the far and the
full model have the same paths. `part-index.ts` reads them once per model. A click sends one ray
into the model. Each shape near the ray gets a search tree over its triangles the first time
(`three-mesh-bvh`), so a click never tests every triangle of the machine, and only the shapes a
click comes near pay for a tree. The mark is the selected pieces drawn once more in one flat
colour (`marks.ts`); the model's own materials are never changed.

## The floor grid

On the Model page the machine stands on a floor with a grid. **Display → Hide floor grid** turns
it off, for you only, and your browser remembers that.

- The lines are at real distances from the workspace's origin, in steps of ten: 100 mm squares
  inside 1 m squares, and so on. As you zoom in, the next smaller squares fade in, down to 1 mm.
  The label at the bottom left says how big the smallest squares you can see are.
- The floor is at the machine's lowest point. So a machine drawn above or below its own zero still
  stands on it.
- It is one flat plane with a small shader (`packages/viewer/src/floor-grid.ts`), so it costs one
  draw and two triangles whatever the zoom.
- Later work uses the same floor: a walking path or an AMR path is a line on it, and a second
  module is placed on it by its position.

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

Apple M4, a 1440 × 900 window, one run each. First the baseline on 2026-12-10, before any
Milestone 3 speed work.

| File | Shown after clicking Model | Longest task while opening | Turning | Zooming | One picture |
|---|---|---|---|---|---|
| Test conveyor | 312 ms | 56 ms | 60 fps | 60 fps | 51 draws, 103,130 triangles |
| Real conveyor, 54 MB STEP | 405 ms | 61 ms | 60 fps | 60 fps | 260 draws, 2,530,086 triangles |
| Sample, 546 MB STEP | 491 ms | 90 ms | 60 fps | 60 fps | 266 draws, 25,300,842 triangles |

The same day, with the simpler copy shown first:

| File | Shown after clicking Model | Longest task while opening | Turning | Zooming |
|---|---|---|---|---|
| Test conveyor | 290 ms | 73 ms | 60 fps | 60 fps |
| Real conveyor, 54 MB STEP | 279 ms | none over 50 ms | 60 fps | 60 fps |
| Sample, 546 MB STEP | 393 ms | 63 ms | 60 fps | 60 fps |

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
the pixels changed nothing, and every cut in triangles helped.

The freeze while opening had another cause. A profile showed about 2 s inside the browser itself,
none of it in Kinemate's code. Switching steps off one at a time found it: preparing the room's
reflections. It held the page for 1.0 s and then 0.66 s on the test conveyor, at every size of
reflection from 256 down to 32 pixels, so the time goes into building its shaders, not into
drawing. Without the reflections the longest freeze was 0.19 s.

So the plain picture drops all three: shadow, smoothing and reflections. The sky light is
stronger there, to give the light the room gave. Measured the same way after the change
(`KINEMATE_NO_CHIP=1 pnpm e2e:local`):

| File | Shown after | Longest freeze while opening | Turning | Zooming | One picture |
|---|---|---|---|---|---|
| Test conveyor | 0.6 s | 0.18 s | 60 fps | 60 fps | 26 draws, 51,566 triangles (the full model) |
| Real conveyor, 54 MB | 1.4 s | 0.58 s | 22 fps | 17 fps | 132 draws, 242,151 triangles (the simpler copy) |

The floor grid came after these numbers. Measured twice each with it on and off, the real
conveyor turned at 16 and 20 fps with the grid and 17 and 23 without: the same within the spread
of one run. Its opening freeze grew by about 0.05 s.

The real conveyor went from 1 to 3 pictures a second to about 20. That is more than the table of
single changes promised (9 fps): the reflections also cost time in every picture, which that table
never tried. While it turns, each picture still holds the page for up to 0.07 s.

Not solved yet: a simpler copy can itself be too big. The 546 MB sample's has 2.4 million
triangles, which without a chip would be about 2 pictures a second (a guess from the numbers
above, not measured). That needs drawing fewer parts while the model moves, which comes with
hiding small parts later in Milestone 3.

The CI test "opening the model never holds the page still for long" guards this: it opens the test
conveyor and fails when the page stands still for more than 1.5 s at a time. CI's computers are
about three times slower than this Mac, so the reflections alone would fail it there.
