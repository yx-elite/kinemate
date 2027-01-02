# The 3D view

How the 3D view in `packages/viewer` works, and how fast it is. Which way is up and which units
each file uses is in [formats.md](formats.md).

## How it draws

- The scene is the workspace's own frame: Z is up, and lengths are in metres. A module is turned
  once, at its root: upright, then around Z so its front faces the front (see
  [Placement](#placement)).
- It draws only when something changed: a turn, a zoom, a resize, a new model. A model that stands
  still costs nothing.
- Repeated parts are drawn as copies of one shape, so 200 screws are one drawing.
- What is far away is drawn in its lighter shape, the one the simpler copy has for it, once nobody can see the
  difference: less than one pixel (`far-shapes.ts`). Thin things, such as the wires of a fence, always keep their own.
- Shaders are built beside the page before the model is first drawn, so the page doesn't stop
  for them.
- The Model page shows `model-far.glb` first, the simpler copy. Then `model.glb` takes its place
  with the camera where you left it. The preview's `data-detail` says which one is on the stage.
- The browser can take the graphics chip away, such as when its driver starts again. Once it gives the chip
  back, the machine and the view cube are drawn again, and the light of the room is made again.
- On a computer without a graphics chip the picture is the plain one: no shadow, no smoothing of
  edges and no reflections of the room. A model of more than 250,000 triangles also stays on its
  simpler copy there. Why is under "Without a graphics chip" below.

## Light and materials

- **Automatic materials.** A STEP file gives a part a colour and nothing else. The view reads the
  colour as a clue (`lookOf` in `packages/viewer/src/materials.ts`): a grey is bare aluminium, a
  very dark grey black plastic, near-white white plastic, and a real colour paint. A colour the
  STEP file made see-through is glass: clear glass when it is a grey, else glass of that colour.
  Nothing is written into the 3D files, so a better rule later needs no new processing.
- **Chosen materials.** The **Materials** tab lists the CAD colours of the machine, each with the
  finish Kinemate guessed and how many parts have it. A finish (aluminium, steel, polished, paint,
  plastic, rubber, glass, checker plate, light beam) and a colour chosen for a CAD colour change
  every part of it. With a part selected, the tab shows that part on top, with its finish and
  where it comes from (chosen for it, its sub-assembly's, or its colour's), and a choice changes
  that part and wins over its colour's. With several parts selected it changes them all, in one step for Undo. **Reset this part** then takes back only the choices
  for that part and the parts inside it. Esc or a click on empty space shows every colour again.
  The selected part's card on the Model page has a **Material** button that opens the Look page
  right on this tab, and the Look page opens on it too whenever a part is selected. Choices are saved as `materials` in
  `look.json`: `byColour` by CAD colour, `byPart` by the path of the copy the choice was made on.
  A path, not the `design`, because the design is a record number in the STEP file and changes with
  every export, while paths stay from one revision to the next. Parts share one material per
  colour, so a colour's choice changes one material; a part with a choice of its own gets its own
  copy (`part-materials.ts`).
- **Copies are one part.** Every copy of a part or sub-assembly, in any sub-assembly, shows one
  material, as in the design program: the parts tree says which paths are copies (they share a
  `design`), and the 3D view draws them all with one shape. Click any copy and the tab shows the
  material you see, such as "Glass · Set for all 6 copies". A choice on any copy replaces one
  made on another, and **Reset this part** works from any copy (`part-copies.ts` in the web app).
  A choice for a sub-assembly reaches every copy of the parts inside it, also copies in other
  sub-assemblies. A copy in Frame B then says "Same as Frame A:1", the sub-assembly that holds
  another copy; Reset Frame A:1 to take it back. Two parts of different designs with exactly the
  same shape share it too, and the tab doesn't know that.
- **Glass, checker plate and light beams** are drawn by a few lines added to three.js's shader
  (`finish-shaders.ts`). The material's defines turn them on, so going back to paint takes them
  off again. Parts of glass or light cast no shadow.
  - **Glass** is see-through and reflects the room. Its colour tints it: the default is a faint
    clear tint, and a darker or deeper colour hides more of what is behind it, as smoked glass
    does. At a slant it reflects more. It is not real refraction: that would draw the machine
    twice in every frame.
  - **Checker plate** is light aluminium with raised diamonds, each about 28 mm long, every other
    one turned. A STEP model has no texture coordinates, so the diamonds come from where a point
    sits on the part, in metres: they are the same size on a step and on a floor plate. Each face
    takes the diamonds of the side it faces most. Far away, where a diamond would be only a few
    pixels, they fade out, so the plate never shimmers.
  - **A light beam** glows in its own colour (red by default), and the sun never lights it. It is
    brightest where you look through most of it and fades at its edges. Along its length it
    fades away from its source. The beam runs along its longest side, and its source is its
    narrower end, as the tip of a cone of light. A beam as thick at both ends, such as a
    cylinder, a box or a light curtain, has no one source: it fades toward both ends. You can
    still click it.
  - The plain picture draws glass and light as see-through colour, and checker plate as plain
    metal.
  - On a Mac with an Apple chip, 200 parts in these finishes drew no slower than 200 aluminium
    parts, and with the same number of draws: glass and light are drawn twice (back, then
    front), but they skip the shadow.
- **The light** is saved as `light` in the module's `look.json`, by the builder. Every setting is
  optional: what is absent is Kinemate's own (`LIGHT_DEFAULTS` and `litBy` in `packages/schema`).
  - `scene`: the room around the machine. It lights the machine and shows in shiny surfaces.
    "studio" is built from code. The other five are free photos (CC0, from Poly Haven) that come
    with the app in `@pmndrs/assets`. Each loads only when it is picked, and nothing is fetched
    from the internet. It shows behind the machine only when the background is Room (see
    [Background](#background)).
  - `sun`: where the sun stands, as one of four ready-made places. `sunDirection` and `sunHeight`
    set it by hand and win over the ready-made place.
  - `brightness`, `sunStrength`, `sunColour`, `shadowSoftness`, `reflections`, `fill`, `tone`.
- The plain picture, for a computer without a graphics chip, has no scene and no metal: metal with
  nothing to reflect shows black. Sun, fill, brightness and tone work there too.

## The Look page

**Look** in a module's pages opens the settings for how the machine shows, beside the machine:
one tab each for the scene (light and background), the materials and the quality. It is the Model page's own stage
(`/model?view=look`), so going from one to the other never loads the model again.
The X at the right of the card's title closes it and goes to the Model page, as the Model tab
does.

- The visual style comes first, then the ready-made choices: backgrounds, six rooms of light, four places for the sun, and
  one slider for brightness. Everything else is folded under **Advanced**.
- In the window that builds, each change is saved for everyone 0.4 s after the last one, so a
  slider you drag saves once. The chip at the top says "Saving" and then "Saved". Going to another
  page, saving a version and closing the window save it at once.
- Anyone else can try a light. A banner says "Look preview. Only the builder can save it", and
  **Reset** brings back the saved light, and so does **Start building**. Nothing is written.
- **Reset scene**, **Reset materials** and **Reset quality** take every choice of their tab back.
  With a part selected, the Materials tab offers **Reset this part** instead.
- The "i" beside a setting's name says what it does, only when asked.
- The machine on the module's Overview stands in the saved light and on the saved background too, or
  in the plain studio when nobody chose one. It keeps Kinemate's own quality, and runs its cycle.
- The model is framed in the space the panel leaves free. On a phone the panel is a drawer.
- The panel is 320 px wide on every tab. Drag its left edge to make it wider, up to 480 px; a
  double-click sets it back. Your browser remembers the width.
- A choice of a few, such as the sun, fills the panel's width. Every word gets the same room
  around it, so the gaps between the words match.

### Visual style

**Visual style** on the Scene tab says how the machine is drawn. It is saved in `look.json` under `style`, and shows on
Model, Look and Motion, in a shared file and in a video. The Overview, the tiles and Compare are always shaded: they show
which machine it is, or what changed.

| Style | What you see | What the settings change |
| --- | --- | --- |
| Shaded | The machine in its colours and materials, in the light you set | Everything |
| Outline | A line drawing: the edges and outlines of every part, with hidden lines left out | The theme says light or dark. Of the backgrounds only Default and Factory. No light, no shadow |
| Realistic | As in a photo: soft shadows, worn paint and metal, a floor that mirrors | Everything but the sharpness, which it sets itself. In the factory it is evening and the hall's own lamps are the light, so **Lighting** hides |
| Ray traced | A photo made by following light: a still on the Look page once the view rests, and a video in Share | In the factory only **Brightness**. Elsewhere all but **Colours**. No quality setting on Look; Good or Best for video |

A setting a style has no use for doesn't show, and is kept for the other styles. Outline and Realistic are Kinemate's own
shaders on three.js, in `packages/viewer/src/styles`: no other program and no download. That folder in short:

- **The guide** (`guide.ts`) is drawn first: for each pixel, which part shows there, which way its face looks and how
  far away it is. Both styles read it.
- **The lines are shapes, not a filter.** `edgesOf` (`edges.ts`) works out once for each shape where a line can run: a
  sharp edge always, a round face only where it is the outline. Each line is a thin strip that the graphics chip turns to
  the camera, so it is as wide and as smooth on every screen. A line is left out where the guide has something before it.
- **Realistic** (`realistic.ts`) draws the parts with the light of the stage, and adds what a photo has: shade in corners and
  under things (`shaders.ts`), wear and dust from where a part stands (`surface.ts`, with no pictures to load), the floor's
  mirror, the hall in the evening (`dusk.ts`), a soft glow round lamps, and a little sharpening.
- **A resting view gets finer.** Each new picture is taken a part of a pixel aside and added to those before it: 12 for an
  outline, and 24, 40 or 72 for Realistic at Standard, High or Ultra (`RESTS` in `styles.ts`). That takes about a second. Then nothing
  is drawn any more. They are added as the eye sees them, not as raw light: else thin wires fade away.
- **A moving view** is one picture a frame, mixed with the ones before it so that it doesn't shimmer. The pixels it can't
  afford go as described under [Quality](#quality), but Realistic keeps its pixels for longer: it takes some off only under 34
  pictures a second (`DETAILED` in `pace.ts`). It is softer than a resting one on every computer.
- **A film** never blurs: each of its pictures is drawn at twice its size, four times over.
- What marks something, such as the selection, a handle or an arrow, is drawn over the finished picture, so it looks the same in every style.
- **Without a graphics chip** every style is drawn shaded. The tiles are off and say why, and the saved choice stays
  for computers that can draw it.

Measured on 2026-12-27 with a palletizing cell of 10,264 parts in the factory, on an Apple M4 in Chrome, while the view turns:

| Style | Screen | Pictures a second | Share of the pixels along a side |
| --- | --- | --- | --- |
| Realistic, Ultra | 1450 px wide, plain | 58 | 100% |
| Realistic, Ultra | 2900 px wide, Retina | 39 | 79% |

No weak PC has been measured yet.

#### Ray traced

A ray traced picture takes seconds, so it can't follow a camera that moves. The live view is drawn as Realistic all the time.
Once it has rested for 0.35 s, a ray traced picture is laid over it. It is one click on the tile: the picture then gets finer by
itself, three times (`PASSES` in `rays/index.ts`: 8, 32 and 80 rays a pixel).

- **A note on the stage** says how far it is. **Save image** keeps the picture that shows as a PNG, as big as the 3D view.
- **The live view comes back** as soon as anything changes, and stays while something shows that only it can draw: a selected
  part, a section, a face marker, the factory's handles or a cycle that plays. The note says what to clear.
- **What it needs:** WebGPU, and a graphics chip that gives a program 256 MB at once (`canTrace`). Without them the tile is off
  and says why, and the machine shows as Realistic. If the chip refuses halfway, the note says so and Realistic stays.
- **Everywhere else** it is Realistic (`liveStyle` in `@kinemate/schema`): on Model and Motion, and in a shared HTML file. Share › Video can also film ray traced, picture by picture (see [share.md](share.md#the-video)).
- **Where the machine stands:** in the factory, lit by the hall's own lamps. In a room, on a round concrete stand in the photo of
  it. With any other background, on paper in that background's colour (`paper` of `backdropOf`), as in a photo studio.

`rays-view.ts` decides when to draw and lays the picture over the stage. It is small and part of the viewer. The ray tracer,
`packages/viewer/src/rays`, is big, so it is a door of its own (`@kinemate/viewer/rays`) that loads only for the Look page or
a ray traced video. In short:

- **`copy.ts`** copies what shows, for the tracer has a graphics device of its own. It keeps the copied
  shapes and materials between pictures (`sync`). **`shape.ts`** rounds sharp edges a little, so they catch the light. **`skins.ts`** and **`floor.ts`** turn each
  finish into a surface, with no pictures to load. A brown part is wood when it is long or full of gaps, and cardboard when
  not (`isTimber`).
- **A scene is kept while the same things show** (`stand` in `rays/index.ts`), for a still and a film alike. Building one stops
  the page for about 0.27 s, so a camera that moved only gets its new place (`updateCamera`). Parts that moved
  (`updateTransforms`) and fading opacities (`updateMaterials`, for `kmGlass` and `kmFade`) change in place too. It is built
  anew when parts hide, show or change material, when the light or background changes, and when a rack of the hall steps out of the camera's way.
- **`grade.ts`** turns light into colours. A place is graded as a photo; a studio keeps every colour true.
- **`frame()`** traces one film picture with fixed noise (`stableNoise = true`) so the denoiser doesn't crawl between frames,
  and watches progress events from the tracer and denoiser with a 60 s stall limit (plus `device.lost` and uncaptured GPU
  errors) so a lost or hung chip fails cleanly instead of hanging.
- **Three packages** do the rest: `three-gpu-pathtracer` follows the light, and `oidn-webgpu` takes the noise out, with weights of
  `oidn-weights` that the app serves itself from `public/rays`. A test fails when those differ from the package's.
- **`patches/three-gpu-pathtracer@0.0.31.patch`** mends two things that break with this three.js: shader code that got lost, and
  pictures of materials that were packed again for every ray. Look at both when you update either package.
- **A browser may empty a WebGPU canvas** once it is on the screen, as Safari does. Saving a still draws and copies in one go,
  and film pictures copy through `onDrawn` in the same task as `grade.draw`.

Measured on an Apple M4 in Chromium on the palletizing cell:

- Still on Look (factory, 1920 × 1000): first picture after 12 s, done after 50 s.
- The same in a window of 1440 × 900, after a small move of the camera: first picture after 3.6 s, and the page doesn't stop for a new scene (2026-12-29).
- Video at 1080p in the factory: first picture 10.7 s (4.6 s copy, 0.3 s tree, 5.1 s trace, 0.7 s denoise); after that, 4.3 s a picture at Good (8 rays) and 10.4 s at Best (24 rays), with in-place transform updates taking ~47 ms vs ~284 ms for a rebuild.
- Video at 1080p in a studio: first picture 8.7 s; after that, 2.3 s at Good and 5.2 s at Best.
- Video at 4K in the factory: 15.3 s a picture at Good and 40.6 s at Best.
- Memory stayed flat (~835 MB) over 100 consecutive pictures. No Windows PC has been measured yet.

### Background

**Background** on the Scene tab chooses what shows behind the machine. It is saved in `look.json` under
`background`, like the light.

| Choice | What shows |
| --- | --- |
| Default | The page's own stage. It follows the light or dark theme. |
| Studio, Soft studio, Dark studio, Soft dark | A wall that fades slowly to the top, over a round floor under the machine. The floor is 3D: it turns with the camera and takes the light. Studio and Dark studio show the floor's far edge as a rounded line; the soft ones melt it away. |
| Factory | A factory hall built in 3D around the machine, at real size. See below. |
| Room | The room chosen under Lighting, out of focus. The 3D view draws it. |
| Custom | A colour of your own. It is kept while another choice shows. |

Each choice is a square tile, four to a row. The drawn tiles (Default, the studios and Custom's colour
wheel) are SVGs that `@kinemate/design` generates from the tokens into `apps/web/public/tiles/`;
Default and Custom have a light and a dark copy. Factory and Room are small photos in the same
folder. The studio tiles show a round podium; the 3D studio floor is flat. The chosen
background's own settings sit at the right of the Background heading, so picking one never moves
the rows below: **Factory settings** for the factory and a colour well for Custom.

The lighting rooms are round tiles: each is a shiny ball that reflects a picture of a room
(`light-*.webp` in the same folder), so they never look like a background. The pictures stand for
the rooms; they are not the room photos that light the 3D view.

- The 3D canvas is see-through, so the page's stage, a studio's wall and a custom colour are plain
  CSS behind it (`backdropOf` in `packages/viewer/src/backdrop.ts`). The colours are the `backdrops`
  tokens in `@kinemate/design`. The 3D view draws Room, the factory and a studio's floor.
- A studio and a custom colour look the same in both themes, because the builder
  picks them for everyone. The floor grid and the view cube follow the background, not the
  theme: light lines on a dark background, dark lines on a light one. A custom colour counts as
  dark below a brightness of 0.45.
- Without a graphics chip there is no scene, so Room shows the page's own stage.

#### The factory

`packages/viewer/src/factory/` builds the hall from code, in real metres, from catalogue sizes:
pallet racks with slotted C-profile uprights on bolted base plates, braced frames, step beams
with end connectors, wire decks on support channels and guards at the uprights' feet; EUR pallets
(1200 by 800 mm) in four wood tones, each board with its own grain and shade, nail heads on
the top boards and the outer boards' corners cut, with loads of separate 400 by
300 mm cartons, some wrapped in film; H-profile steel columns with striped guards, roof trusses
10 m up, ribbed walls and high-bay lamps; and fire extinguishers and warning signs on the columns.
Every picture on them, such as concrete, wood or a carton's tape and label, is drawn on a canvas.
Nothing is downloaded, and nothing but the choices is saved.

| File | What it builds |
| --- | --- |
| `factory.ts` | The hall for one layout, what each zone builds (`ZONES`), the round handles, and which side steps aside |
| `hall.ts` | Floor, walls, roof, steel, lamps, safety items, loading docks and gates |
| `crane.ts` | The overhead crane, its runway and its hook |
| `racks.ts` | Rows of pallet racks |
| `pallets.ts` | The EUR pallet, its loads of cartons and their film |
| `bench.ts` | The workbenches in a row of benches |
| `cabinet.ts` | The red tool cabinet on wheels in a row of benches |
| `shapes.ts` | `Drawings` (one drawing per kind of piece) and `Props` (one shape per material) |
| `textures.ts` | The pictures, drawn on a canvas once a stage |

- **Factory settings**, on the Background heading, opens the factory's own page: the space
  between the machine and the aisle line (1 to 20 m), then the hall (the floor and the crane),
  then what stands on each side, then the racks' shelf levels (2 to 5) and how full the shelves
  are, right under the plan that places them. They are saved as
  `background.factory`; what is absent comes from `FACTORY_DEFAULTS`: 4 m, racks on the left,
  right and back, the front empty, 4 levels, half full, a concrete floor and no crane.
- The page shows the sides on a small plan from above. The middle is one drawing of a machine, not
  your model, so the plan keeps its size however big the machine is. Each side is a button with a
  small drawing of what stands there; an empty side has a dashed edge (`slot-sm`). Under the plan,
  "Machine front" marks the front side. The sides are named from the machine's front: when the
  builder sets another front (see Placement), the machine turns and the sides turn with it, so
  what stood behind it stays behind it. Only the hall's size changes. The drawings are in
  `plan-pictures.tsx`. **Presets**, on the Layout heading, sets every side, the floor and the crane in
  one click: Warehouse, Assembly, Dock or Empty hall.
- The sides follow the workspace's axes: left is -X, right +X, back +Y and front -Y. The camera
  starts at the front. Each side holds one zone, out from the aisle line:

  | Zone | What stands on that side |
  | --- | --- |
  | Racks | A row of pallet racks, with the levels and fill chosen |
  | Benches | Steel workbenches facing the machine (`bench.ts`). Each has a blue-grey base with a foot rest, a light grey top with a mat, three drawers under the right side, and an aluminium frame at the back with a shelf, a pegboard of tools, small bins, sockets and a lamp. The fill sets how many bins and tools there are. Every fourth place holds a red tool cabinet on wheels: steel with three drawers, a black bar handle on each, and four castors that turn |
  | Dock | Roller doors in that side's wall, one in each bay between its columns, each with a dock lamp, red and green lights and pallets waiting in a marked place |
  | Gate | A wide opening through that side's wall with no door, for forklifts and people, up to 4.5 m wide and 4.5 m high, in the bay nearest the middle so it never cuts a column. A steel frame stands round it, with striped posts and a bollard in front of each, and a lane with a crossing for people runs from the aisle line out through it onto a concrete yard |
  | Empty floor | Nothing: the floor runs up to the wall. It is not a gate; doors come only from a dock |

  Each zone has one builder in `ZONES` (`factory.ts`). A new zone is one more name in `Zone`
  (`@kinemate/schema`) and one more builder there. Roller doors come only from a dock, so an empty
  side is a plain wall. A gate's builder also says where its opening is, and `shell` builds that
  side's wall in pieces around it: a real hole, through which you see the yard fade into the haze.
  The first gate adds 3 draws (the posts' stripes, the bollards and the yard); a second gate adds none.
- The floor is grey concrete with yellow lines, or epoxy: a smooth paint in the colour you choose under **Floor colour**, grey at
  first. Its lines are green, or yellow or white where green wouldn't show on that colour (`paintFloor` in `hall.ts`).
- The overhead crane looks like a real one. A yellow girder sits on two end trucks with wheels and
  motors. They run on dark steel beams held by the columns. The girder runs over the tallest racks,
  above the aisle in front of the back racks. An electric hoist with a rope drum hangs under it.
  Two ropes hold a striped hook block with a steel hook and a latch. The hook's bottom hangs 3.8 m
  up, above people's heads, and the hoist waits near the right wall, so the hook never hides the
  machine. Flat cables hang in loops beside the girder, and a yellow control box with buttons hangs
  on its own cable. The crane adds 10 draws and about 11,000 triangles.
- While that page is open, a round handle stands on the aisle line on each side. Drag one to move
  the aisle line and what stands beyond it: it moves at once, and the slider follows.
- It is a doll's house: from outside, the walls and the roof don't show, and whatever stands on a
  side the camera is beyond steps aside: racks, doors, signs, columns and the crane's beam along that
  wall. Once the camera is as high as the lamps (8.2 m), the lamps and the roof's steel step aside too. So
  the camera goes anywhere and nothing of the building stands before the machine. Each copy knows its
  part of the hall, and stepping aside hides its copies without another draw.
- It costs little (measured on the conveyor sample, Apple M4): about 40 draws and up to 90,000
  triangles more (full racks on three sides, 5 m around), against the machine's 260 draws and 2.5 million triangles, at 60 frames a
  second either way. Each kind of piece is one drawing of many copies, whatever side it stands on,
  so a second side with the same zone adds no draws. The hall casts no shadow: real shadows would
  draw it all again for each picture. A soft dark patch lies on the floor under each bench, tool
  cabinet, rack row, column, dock door, waiting pallet and gate post instead (`shadeOn` in
  `hall.ts`), drawn once, one draw for them all.
  Far away the hall fades into a haze.
- A new layout, such as each step of the space slider, builds the hall again but keeps its
  materials and pictures: freeing a material frees its shaders, and building them again held the
  page still at every step. The factory frees them when it goes.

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
- **Never more pixels than a chip can hold.** A picture has at most 8 million pixels, and 4.5 million while pictures
  follow each other (`sharpnessOf` in `pace.ts`). Ultra on a Retina screen would be over 10 million, and the page's own
  panels would wait for each picture.
- **Automatic**, the choice of a module nobody changed, starts at High. When turning the model
  stays below 27 pictures a second for a second and a half, it steps down to Standard, once, and
  the tab says so. A file that is loading doesn't count. It never steps back up by itself: choose
  a level again, or open the page again. The 27 (clear of a 30 Hz screen) and the second and a half are a first guess, not
  measured on slow computers yet (`packages/viewer/src/pace.ts`).
- **Sharp when still.** While the picture moves, it is drawn at 1× at most, and at its own sharpness again
  0.2 s after it rests (`SHARP_WHILE_MOVING` in `pace.ts`): while you turn, move or zoom, while the camera
  glides or the machine steps aside for a panel, in the tour, and while the cycle plays. So
  Ultra or a sharpness above 1× looks the same in a still picture, and moves smoothly. On the 220 MB full line at Ultra and
  2× sharpness, on an Apple M4 at Retina size, turning went from 17 to 48 pictures a second.
- **Less sharp only where it must be.** A moving picture that stays under 50 pictures a second (34 in the realistic style) is drawn with fewer
  pixels, down to 0.6 of its sharpness along each side (`createEase` in `pace.ts`). It judges ten pictures at a time. When
  fewer pixels don't make it faster, the time goes elsewhere, such as into a slow screen, so it gives them back. It
  starts over for another machine, quality or a view of quite another size. Not without a graphics chip, where the time goes into triangles.
- **The shadow stays while the camera moves.** The sun stands still with the machine, so turning
  the camera, or a panel that opens beside the machine, draws the picture again but not the shadow. Only a change to the machine draws the
  shadow again: a part that moves, hides, fades or is cut. At Automatic on the same full line this
  took turning from 37 to 48 pictures a second.
- **A shadow's edge has no dots.** Out of the box three.js looks at five places of the shadow map for each pixel and
  turns them another way for each, so a soft edge is a fine pattern of dots, plain to see close up on a screen with
  1 pixel per CSS pixel. `softenShadows` has every pixel look at the same 12 places instead. They stand in the shader as
  numbers, so a picture takes as long as before: 9.4 ms against 9.7 ms close to a machine of 4,000 parts and 8.6 ms against
  8.5 ms for all of it, at 3200 × 2000 pixels on an Apple M4. It changes the text of three.js, so a test fails when an update
  of three.js moves those lines.
- **A cycle casts few shadows.** While it plays, the shadow is drawn in every picture. So everything that stands still
  casts it as one shape, and each moving group as one more that goes along with it (`shades.ts`). They are made in
  spare moments; until then, and while the machine is cut, each part casts its own.
- **Dragging an edge or the window** keeps the picture's size and lets the page show it bigger or smaller, and draws
  it in its new size once the edge stands still for 120 ms. A new size takes a new picture from the graphics chip.
- **Shadow on the floor** shows or hides the machine's shadow on the floor.
- **Floor grid** is the same switch as under Display. It is yours, not part of the saved
  quality.
- In a browser that draws without a graphics chip the tab says so. There the picture has no
  shadow and no reflections, and it never steps down.
- **Reset quality** takes every choice back.

## Selecting a part

On the Model page a click on the machine selects the part under the pointer, and a click on a row
of the parts tree selects that part or sub-assembly. Both show the same selection.

- The 3D view marks the selected part in see-through lime on every stage, as in the prototype:
  the part's own shading shows through, and the outline glows. It blinks once every 1.4 s, from
  thin and see-through to a fuller, paler lime and back. It never darkens the lime, which would
  look olive. For someone who asked for less motion, and without a
  graphics chip, where each picture costs a lot, it holds still. A sub-assembly marks every part
  inside it.
- The tree is slim, 24 px a row (32 px for a finger). A row ends with how many parts are inside it, or
  "×4" for four copies of one design. The fasteners of one sub-assembly share one row at its end,
  **Fasteners**, which opens to show them. While you scroll, the levels above the first row stay on top.
  On Motion, a part that a belt or moving group names has a small sign of what moves it.
- The tree opens the rows above the selected part, scrolls to its row and raises it. The arrow
  before a row opens and closes it, and with Alt every row inside it too; the row itself selects.
  Nothing closes by itself. **Collapse all** in the tree's title closes every row below the top
  level.
- **Search parts** in the tree's title, or ⌘F or Ctrl+F anywhere on the stage, pops a search
  box open below the title. It keeps the rows whose name has the words, with the levels above them
  opened, marks the words and says how many it found. A row of copies stays as you left it, and
  opens to only the copies found. The choice under the box keeps all parts, the ones that show or the
  hidden ones. Enter selects the first row found. Escape clears the words, then shuts the box. An
  empty box also shuts a moment after the pointer leaves the card.
  Shut, the box forgets its words and filter.
- **Several at once.** Shift and a click in 3D adds a part, or takes it out again. In the tree Shift takes every
  row from the last one you clicked to this one, and ⌘ or Ctrl adds or takes out one row. A plain click
  selects one part again. Shift and a click beside the machine changes nothing, and Shift and a drag still moves the
  camera. A sub-assembly stands for the parts in it, so a part chosen with its sub-assembly counts once
  (`selection.ts`).
- With several selected, the panel's title counts them, such as "6 parts", and lists them by number, one line for
  each design, with "×4" for four copies. The 3D view shows only the marks, no numbers. Hide,
  Show only, Fit, Material, the fastener answer, Add motion and Add to chat work on all of them, and one
  Undo takes such a change back. A right-click on one of them opens one menu for all; on another part it selects
  that part alone. One message takes 20 parts at most, and **Add to chat** says so above that.
- **Select all copies** selects every copy of the selected parts, anywhere in the machine, also hidden ones: in the
  menu of a part or a row of copies, by ⌥⌘A (Ctrl+Alt+A on Windows), and as **Select all** beside "One of 4" in the panel.
  Copies are the parts with one `design` in the parts tree (`part-copies.ts`), so two parts that only look alike are not
  copies.
- The details panel, called Part here, says what is selected: its name, whether it is a part or a sub-assembly of
  how many parts, how many copies of its design the machine has, and what it sits inside.
- **Escape**, the close button of a floating card, or a click beside the machine selects nothing. A drag turns
  the model and never selects.
- The address carries the selection as `?part=<path>`, so a copied link or a reload opens with the
  same part selected, also after going between Model and Look, which keeps the selection. The
  **Material** button and the Look card's close button stay on the revision the address names. A
  path the revision doesn't have shows a card that says so. Several parts are one `part` each. An address
  over 6,000 characters would not open everywhere, so a selection that long stays out of it.

How it works: the model file names the part of every drawn piece (`extras.part`, and
`extras.paths` for a shape drawn many times, see [geometry.md](geometry.md)), and the far and the
full model have the same paths. `part-index.ts` reads them once per model. A click sends one ray
into the model. Each shape near the ray gets a search tree over its triangles the first time
(`three-mesh-bvh`), so a click never tests every triangle of the machine, and only the shapes a
click comes near pay for a tree. The mark is the selected pieces drawn once more on top of
themselves (`marks.ts`); the model's own materials are never changed. It is not lit by the
stage's sun, which washes lime out to cream: its shading comes from a small painted ball, a thin
pale lime where a face looks at you, fuller lime at an angle and almost solid at the outline. While it blinks
the 3D view draws 30 pictures a second; with nothing selected it draws only when something
changes. The mark casts no shadow, so a picture for the blink alone keeps the last shadow and
leaves the view cube still.

## Hiding parts

On the Model page you can hide parts that stand in the way, to see what is behind or inside them.
It is a help for looking, for you only: your browser remembers it for each revision, and nothing
is saved in the workspace. Builders and viewers can both do it, and nobody else sees it.

| Where | How |
| --- | --- |
| Parts tree | The eye at the end of the row you point at, in the place of its amount. On a touch screen every row has it |
| Selected part's panel | **Hide**, under the facts. It says **Show** while the part is hidden |
| Keys | H hides the selected parts, or shows them again. Shift+H shows every hidden part. I shows only the selected parts |

In Camera view on the Motion page the same buttons and keys change the film instead: see "Hidden parts" in
`docs/motion.md`.

- Hiding a sub-assembly hides every part inside it. A row that stands for several copies hides
  them all.
- A hidden row stays in the tree, greyed, with a dim crossed eye, so you can bring it
  back. The rows inside a hidden sub-assembly read as hidden too. Showing one of them brings back
  that part alone: the parts beside it stay hidden.
- While anything is hidden, **Show all** in the tree's title, an eye and a number, says how many
  parts are hidden, and shows them all again. Its tooltip says it in words.
- A hidden part stays selected, so **Show** on its card or H brings it back. It is not marked while
  it is hidden.
- In 3D a hidden part is not drawn and casts no shadow. A click goes through it to the part behind,
  and Fit to screen and Reset view frame only the parts that show. The floor stays under the whole
  machine, so it never moves when a part hides.
- The keys work as the other keys of the stage do: not while you type in a text field, nor while a
  menu or dialog is open.
- The Look page is the same stage, so what you hid stays hidden there too. The keys work there as
  well.

### Show only

**Show only** on the selected part's card (the square with a dot, between the eye and Fit), or
I, hides everything but that part or sub-assembly, to look at it alone. While it lasts the button
takes the main button's colours. A note at the top of the stage says what shows, and its **Show the
rest** brings back everything else, as do I again and the same button on the card.

- It hides nothing for good: what you hid yourself stays as it was. The parts you hid inside the
  part that shows stay hidden, and when it ends the rest comes back as you left it.
- The part itself shows even if you had hid it.
- You can select other parts while it lasts. **Show only** on another part shows that one alone
  instead.
- The tree reads the parts left out as hidden, and **Show all** counts them. Showing one of them, by
  its eye or H, ends it, and so does **Show all**.
- Your browser does not keep it: a reload, or another revision, shows the rest again.

### See through what is in the way

While the camera follows what Kinora looks at, the parts in front of it turn see-through, so you see
the part even deep inside the machine (`see-through.ts`). **Make obstructing parts transparent** in the
chat's title turns it off, on this browser. It is on at first.

- **When it looks.** Once the camera rests, rays go from the camera to 27 points spread through
  what is looked at, a part's box or a space. Every part a ray meets before it gets there turns
  see-through, at most 40, the closest to the target first. Turn the camera yourself and it looks
  again from your side once the camera rests.
- **What never turns see-through:** what is looked at, the selected and marked parts, and a hidden
  part.
- **Back to solid** when Kinora looks at something else (until the camera rests there), when the
  chat ends or closes, when you switch it off, and when you click on the stage.
- **A step's glass.** The handle's `setGlass(paths)` draws the parts a playing step names
  see-through, in place of what is looked at. A click on the stage leaves them. `setGlass(null)`
  brings back what is looked at. The dock sets it while the step plays and clears it after, or when
  it goes. A part you hid stays hidden: it gets no glass, here and in a tour shot.
- **A tour shot's glass.** `setGlass(paths, "tour")` sets glass from the tour, kept apart from the
  step's, and the stage draws both. `inTheWayOf(views)` finds what is in the way for a list of
  views, each a camera pose, the cycle's time and the paths looked at: it poses the machine at that
  time, casts the same rays at the parts looked at, or at a small box round the camera's target
  when none of them shows, and gives the parts they meet, at most 40.
- **It fades.** A part never jumps: it fades from its own look into glass in 0.35 s, easing in and
  out, and back the same way. Meanwhile a copy in its own materials fades out as the glass fades
  in, so the look stays the same at the start and the end. A part that fades back keeps its own
  pieces hidden until it is solid. Hiding a part is at once, so it turns every see-through part
  solid at once too. Someone who asked for less motion sees no fade.
- **The look.** Faint cool grey, about 15% in the middle and fuller at the outline, the same in
  both themes. Never lime, which marks the selected part.
- **Built like hiding.** The parts' own pieces are hidden, so a click goes through them, and a
  see-through copy of each is drawn where it stands. The model is never rebuilt. Like a hidden
  part, a see-through part casts no shadow. Fit to screen and Reset view still frame it.
- **How long it takes.** Measured on 2026-12-12 on the real conveyor (54 MB STEP, 417 parts), with
  the graphics chip: looks at 30 parts across the machine from the whole-machine view, half a second
  apart, two rounds. One look takes 5.5 to 5.8 ms in the middle and 14 to 16 ms at most, about one
  frame, once each time the camera rests and never while it moves. The rays are most of it (4.4 to
  4.8 ms); the glass and its fade take 0.1 to 2.5 ms.
- **The rays' search trees are built ahead.** Rays find what they meet through a search tree per
  shape, which a click builds only for the shapes near it. A look's rays cross half the machine, so
  the first look built them all at once: 400 ms with the page held, and 30 to 50 ms for later looks
  that met new shapes. So once Kinora looks at something, the trees are built in spare moments, a few
  shapes at a time, while the camera still glides. On the real conveyor that took 281 ms, with no
  task over 50 ms. Opening a model doesn't build them.

### Fasteners

Screws, bolts, nuts and washers hide at first, because a machine can have thousands and they hide
what matters. A note at the bottom of the stage says how many hide, with **Show**, and **Hide**
once they show. On a phone it stands under the builder's chip, and steps aside while a part's card
is open there. Pins, circlips, keys, springs and wall plugs are no fasteners: they stay on screen.
So do screws and nuts that drive an axis or carry goods, such as a ball screw, a lead screw or a
screw conveyor, and parts that only have to do with screws, such as a screw hopper.

- The worker decides for each shape while it makes the part list (`fasteners.py`), and writes it in
  `parts.json` as `fastener`. A name with a standard word or number, such as "SHCS", "Washer M6",
  "Sechskantschraube" or "DIN 912", makes it **sure**. A name that says pin, circlip, spring and
  the like makes it none, and so does "Ball Screw", "Lead Screw Nut" or "Screw Conveyor". A "Ball
  Screw Lock Nut" is still sure. A name decides before the shape is looked at.
- The last main word of a name counts. "Screw Hopper", "Bolt Bracket" and "Schraubendreher" are none.
  Sizes, codes and words that only describe a fastener (`DESCRIBES`, such as "Zinc" or "Grade") don't
  count, and neither does what stands behind a comma or "for" and "with": "Screw M5 x 12 Zinc" and "Slot
  Nut for Profile 40" are sure, "Bracket for Bolt M8" is none. With a thread size before the last
  word, as in "Bolt M8 Gearbox", the shape decides. A part longer than 500 mm, or wider than 120 mm on
  two sides, is never a fastener.
- A machine keeps what the rule said when it was processed. A newer rule counts for STEP files imported from
  then on: the cache recipe stays, because raising it takes every machine off the screen until someone builds
  it. In a machine from before, answer **Fastener: No** on the part's card.
- Any other name is a **maybe** when the shape looks like a fastener: a round shank of a standard size with a wider
  head on its line, a six-sided block with a hole, or a thin ring, and never bigger than 80 mm.
  Only the sure ones hide. A part whose box is longer than 120 mm is never measured face by face
  (the box can be up to half again bigger than the part). In the shape check, round faces on more
  than 16 centre lines, such as a plate full of holes, make a part none. So a machine of 9,000
  parts takes under half a second more.
- The builder answers for a part on its card (**Fastener: Yes / No**), and for the maybes in
  **Check** beside the note. An answer holds for every part of the same name, in this revision and
  the next ones, and is saved in `look.json` as `fasteners`, by name. An answer that repeats what
  the name said already takes the answer back. Everyone else sees the answer on the card.
- The fasteners are one group in what your browser keeps: they hide or show together, and one
  of them can come back on its own from the tree or its card, as any part can. **Show all** and
  Shift+H show them too. A fastener you hide by hand stays hidden when the group shows.
- The list comes from `GET .../revisions/<revision>/fasteners`, read from `parts.json` and the
  answers in `look.json`. The model shows once the list is read, so no fastener vanishes after it
  appears. When it can't be read, nothing hides as a fastener and the card has no Fastener row. When
  it was read before and only the next read fails, the list there is stays.
  The builder's answer goes to the same address as a POST. When two answers cross, the screen
  keeps the one sent last.

### Small parts

**Display → Hide small parts** is a slider: every part shorter than its size on its longest side
hides. It stops at Off, 5, 10, 20, 30, 50, 75, 100, 150, 200, 300 and 500 mm, and says how many
parts it hides. On a big machine it leaves the frame and the large parts, which are easier to read
and faster to turn.

- The size is the longest side of the part's own box, measured by the 3D view from the model it
  draws (`sizes()` in `part-index.ts`), and heard through `onSizes`, in metres. The page turns them
  into mm. A part turned on a slant is not measured bigger than it is.
- The small parts are one more group in what your browser keeps, as the fasteners are: one of them
  can come back on its own from the tree or its card. A new size hides them all again. **Show all**
  and Shift+H set the slider back to Off.

How it works: the paths go to the preview as `hidden`, and `data-hidden` says how many there are.
`hiding.ts` finds each path's pieces through the same index the selection mark uses
(`part-index.ts`), and nothing is built again. A mesh drawn once is switched off. A copy of a mesh
drawn many times shrinks to a point where it stands, and its place is kept to bring it back, so the
other copies stay in their one draw. Picking, framing and the mark ask `hides` and skip the hidden
pieces. The list lives in the page (`hidden-parts.ts` in `components/model`), which also works
out what a hidden sub-assembly hides.

How fast it is, measured once on 2026-12-11 on the test line (`uv run kinemate-make-test-machine
line`: 589 parts, 114 draws, 207,148 triangles), Apple M4, in the test browser with the Mac's own
graphics chip. A throwaway test clicked the eye of the whole machine and of each sub-assembly 20
times each:

- The page's own work for one click (the tree, the card and the hiding in 3D) took 3 to 5 ms
  (medians), 8 ms at most.
- The picture with the part hidden came on the next frame: from the click to the next picture took
  33 ms (medians 32 to 34 ms), the same as two frames with nothing to do (33 ms). So hiding adds no
  frame.

## Moving around

Drag to turn the model, right-drag to move it, scroll or pinch to zoom. A bar at the bottom right
and a view cube at the bottom left do the rest, on the Model and Look pages:

| Control | Key | What it does |
| --- | --- | --- |
| Undo, Redo | ⌘Z and ⇧⌘Z (Ctrl+Z and Ctrl+Y) | Steps back and forward through your changes to the look |
| Reset view | 0 | Frames the whole model from the side the camera starts on, front right and above |
| Fit to screen | F | Frames the whole model from the side you look from now, or the selected parts when some are selected. The part's card has a **Fit** button too |
| View cube | 1 to 6 | Front, back, left, right, top and bottom. A click on an edge or a corner looks from there |
| Views | Shift+1 to Shift+9 | The views the builder saved, for everyone. See [Saved views](#saved-views) |
| Placement | | Which axis is up, which side is the front, and the floor's height. See [Placement](#placement) |
| Orbit below floor | | Lets you turn the camera under the floor. Off at first; your browser remembers it |
| Display | | The floor grid, the counters and the small parts hidden, and on the Motion page the arrows and labels, for you only |

- Front is the side at -Y, where the camera starts. From the top, the front is at the bottom of the
  picture. The machine's own front is turned to face there (see [Placement](#placement)), so the
  view cube's Front and the factory's front side follow it by themselves.
- The camera glides to each view in under half a second, or jumps there for someone who asked for
  less motion. A drag or a scroll stops the glide. Between two sides across from each other, such as
  Left and Right, it goes round the machine, never under the floor.
- A view is framed in the free part of the stage, like the first view, and stays framed there
  when a card beside it opens or folds, until you move the camera yourself. A card that opens
  while the camera glides to a view turns the glide toward the new framing: it never jumps.
- You can't turn the camera below the floor yourself, unless **Orbit below floor** is on. With it
  off, a drag after a level view, such as Front, stops at the floor. The bottom view goes under it,
  and you stay under the floor until you turn back above it. With it on, a drag goes all the way
  round (`setBelowFloor` in `stage.ts`). Turned off while you are under the floor, the camera stays
  there until you turn back above it.
- One undo step is everything saved together: a slider you drag, or a reset that changes several
  choices at once. Turning the camera is never a step, as in a CAD program. The steps last while
  the page is open.
- Undo never takes back someone else's work. Once a teammate or another window of yours saved one
  kind of choice, such as the light or the views, your steps that changed it are gone. Your steps for
  the other kinds stay. A part you hid comes back with Undo only on the STEP file you hid it on.
- The keys work anywhere on the page except while you type in a text field, which keeps its own
  undo. While a menu or dialog is open, the number keys and F are its own.
- The cube is cut into tiles like a keycap (`cube-shape.ts`): 6 faces with their corners cut off,
  a flat bevel on each of the 12 edges and a hexagon on each of the 8 corners, 26 pieces in all.
  A light seam shows between the tiles and fades toward the back, as the outline does. While
  **Transparency** is on the cube is glass (`glass`): you see its far edges, the ring, the axes and the
  machine through it, and only the names on it stay solid. The far tiles and seams are drawn first,
  then the near ones, and a stencil keeps the outline from showing through. The piece
  under the pointer turns see-through lime, the live colour, and a click looks from it. It
  stands on a compass ring, north at the back, with the X, Y and Z axes from its front left bottom
  corner in red, green and blue, as in every CAD program: the one place blue is used (`viewCube` in
  `@kinemate/design`). Six hidden buttons, one per face, let a keyboard or a screen reader use it.
- The cube has the same shape in both themes; only its colours change. The dark colours are the
  dark page's own (`uiColors.dark`), in the same steps as the light cube, and the dark seam is the
  dark theme's strong edge. The dark cube is drawn without tone mapping, which takes a fixed amount
  off very dark colours and made the cube darker than the stage, and blue.
- The cards on the left and right end above the cube and the bar, so they never cover them.
- The cube turns around its own middle. Its camera stands just far enough back that the axes, their
  letters and the ring stay inside the box from any side.
- The cube is a small 3D scene in its own 168 px canvas (`cube-widget.ts`), so pointing at it never
  draws the machine again. The stage tells it which way the camera faces each time the camera turns
  (`watchView`), and the cube draws only then, or when the pointer moves over another piece.

### Saved views

The builder saves how the camera looks now as a named view: **Views → Save view**, with a name, or
"View 1" and so on when it is left empty. A module keeps as many views as it needs, in a list the
builder orders. A click on one goes there, and the first nine also go with Shift and their number.
Everyone sees the builder's views and uses them; only the builder saves, renames, moves or deletes
them, and Undo takes any of that back.

- To give a view a key, drag it up by its grip, or press the up and down arrow keys on the grip.
  The pencil renames it in place: Enter or a click away keeps the name, Escape keeps the old one.
- From ten views on, a search field finds a view by its name. Moving waits until the search is
  empty, so the whole list is in sight.
- Each module has its own list, so a long line never collects all its views in one place.
- The views are saved in `look.json` as `views`, a list in the builder's order (see
  `docs/workspace-files.md`), with the look's other choices, so a teammate gets them on the next
  load. Each has an id that stays when it is renamed or moved.
- A view is kept in the machine's own frame, so it stays on the same side of the machine when the
  builder changes which way is up or where the front is.
- A view can also say what it is for: the parts it shows (`parts`). Such a view frames those
  parts afresh each time you go to it, from the side its camera looks from, so it stays right after
  a new STEP revision or when the parts moved. Parts that are hidden or gone count for nothing, and
  when none of them shows the camera goes where the view was saved. The views Kinora suggests use
  this; a view you save yourself is a plain camera.
- A view saved while the machine is cut keeps its cut, and going to it cuts the machine there. A
  view without one takes the cut away. Its row in the Views card, and in the card of views Kinora
  suggests, shows a small scissors mark.
- After you go to a view, or fit a part, the camera stays where it is when a card opens or folds,
  as after you move it yourself.

How saved views and fitting a part work in the stage: the preview's handle has three more calls
besides `resetView`, `fitView` and `viewFrom`. `pose()` says where the camera stands and what it
looks at, in metres, in the machine's own frame: the axes of its drawing, inside the group that
stands it upright and turns it to its front (`camera-pose.ts`). So a saved view stays on the
machine when its up axis or front changes. While the camera glides, it gives where the camera is
going. `goTo(pose)` turns the pose back into the scene and glides there the same way a view does,
or jumps for someone who asked for less motion. A pose from below the floor stays there, as the
bottom view does. A pose with `parts` (`ViewPose`) frames those parts from the pose's side, as
`fitParts` does. `viewOf(paths, from)` works out such a pose without moving the camera: the parts
framed from `from`, a direction in the machine's own frame, and with `cuts` also a cut through the
middle of those parts, square to `from` (`cutFacing` in `cut.ts`). The chat uses it for the views
Kinora suggests. `pose()` includes the cut while there is one, and `goTo` puts a pose's cut on the
machine, or takes the cut away for a pose without one. `fitPart(path)` frames the pieces of one part, or of every part in a
sub-assembly, from the side the camera looks from now, with the same framing as Fit to screen
(`framing.ts`) and in the free part beside the cards. `fitParts(paths)` frames several together,
such as one moving group, and `fitBox(low, high)` frames a space of the machine, given in metres
in the machine's own frame, as `pose` uses it. The Motion page uses both to follow what Kinora
looks at. `marked` gives parts the selection's mark as well, such as the parts of one moving group. Hidden pieces don't count, and when nothing
of it shows it does what `fitView` does. After `goTo` and `fitPart` the camera is yours: it stays
put when a card opens or folds, until Reset view, Fit to screen, a view or a new machine frames it
again. The zoom limits and how far the camera sees grow for the new distance, so a pose far out is
not cut short and a small screw can be framed close up.

### The tour's camera

The showcase tour (see "The showcase tour" in `docs/motion.md`) moves the camera itself, each frame.
These calls on the preview's handle serve it. `shotOf(paths, from, seconds)` works out where a
shot's camera stands, as `viewOf` does, but framed in the whole box, because no card covers the
machine while a tour plays. It frames the parts where they stand at each of the cycle's `seconds`,
so a part that travels stays in the picture, with room for the camera's move (`SHOT_ROOM`). It shows
at least a share of the machine's size, so a small part is not filled edge to edge, and at most 40%
of it across the floor (`SHOT_MOST`): a long part, such as a belt, is framed round its middle, and the
shot's move travels along the rest. A shot of parts looks from 18° above them (`SHOT_HEIGHT`), low, as
a camera beside the machine; one from the top stays above. No `paths` frame the whole machine. `shotsOf(paths,
sides, seconds)` does the same from several sides, and measures the machine only once. `steer(pose)` holds the camera at a pose until the next call: no glide, no
turning by hand, and the picture fills the whole box. `steer(pose, frame)` puts the picture in a rectangle
of the box instead, for Camera view: the frame shows exactly what a box of its shape would, the scene goes
on round it (`picture-frame.ts`), and your hand can take the camera, which `watchTaken` hears.
`steer(null)` glides the camera back to the view before. `eachFrame(listener)` calls `listener` in each frame, once the cycle and
the camera stand where it draws them, so what is laid over the view moves with it.
`onScreen(points)` says where points of the machine fall on the box, for the Callout look's line and
ring, `cameraOnScreen(pose)` how to draw a camera that stands on the machine, and `middleOf(paths)` where the
middle of some parts stands now. `measure(paths)` gives the box round some parts as they are drawn, the same
wherever the cycle has them now, and hidden or not: a camera that follows a part goes by its middle.
`shotPicture(shot, width)` draws a small picture of a shot's pose, in the film's shape, with the cycle at its
time, its own see-through parts and no section cut, as a PNG data address, for the camera's row and the Shot panel; the
view on screen stays as it was. `monitor(canvas, pose, hiding)` keeps in a canvas what a camera sees now, drawn at most
four times a second, and not at all where the view is slow.
`setFilmHiding(hiding)` hides what the film hides (`FilmHiding` in `@kinemate/schema`), in place of the parts you hid for
yourself, until `setFilmHiding(null)`. `hiddenAs(hiding, run)` does it only while `run` works something out or draws
a picture beside the screen: `monitor`, `shotPicture`, `shotOf` and `inTheWayOf` see the film's parts that way.
`fliesPast(poses, seconds)` says whether a camera that goes through `poses` flies past a part so close
that it sweeps across the picture, or through one (`fly-past.ts`): a part that reaches into a box right
in front of the camera, as deep as 30% of the way to what it looks at and 8% to each side. It takes
about 7 ms for a glide on a cell of 10,264 parts.

`clearWay(ways, seconds, looked, moving)` picks the side a shot looks from (`cover.ts`). Each way is the
camera's places through a shot from one side. 45 rays go from the camera to the part of the picture
that the parts looked at fill. A way is clear when, from each of those places, other parts meet at most
20% of the rays before 80% of the way, and none sweeps past the camera. When no way is clear, the one
where parts meet the fewest is taken. From the chosen side, 480 rays find each thin post that is still
in the way: those parts become glass. A part that touches what is looked at, such as the housing round
a rod, becomes glass only when such parts cover more than 70% of it, and a belt's own frame never
does. See-through parts count as solid here, and the picture is the whole box, as the tour shows it,
also while a card lies over it.

`film(width, height)` is for making a video (`record-film.ts`, see "The video" in `docs/share.md`). Until
its `end()`, the 3D view draws only the pictures asked for, `width` by `height` pixels: `draw({ after,
playhead, pose })` puts the cycle and the camera where they belong and moves the glass on by `after`
seconds. Its clock is its own, so a slow computer makes the same film, and the picture is never drawn
coarser because it is slow. The canvas holds the picture only until the task that drew it ends: copy it
at once.

How the camera moves within a shot is `shotPose(base, move, u, up)` in `tour-camera.ts`: a slow,
even pace with soft ends, as a camera on a dolly, that keeps what the shot shows in the picture and
stays near its framing. `dollyPose(start, end, u)` moves a shot that sets its own camera straight
from its start to its end, with the same pace. `walkCamera(way, eye, up)` in `walk.ts` gives where a camera
that walks stands and looks, along a `walkWay` through points on the floor (see "Walking" in `docs/motion.md`). `glidePose(from, to, t)` goes from one shot to the
next: what it looks at moves straight across while the camera swings round it. `playhead()` on the
handle says where the cycle stands, so **Set start** can set a following camera back to its step's
start.

A walk stands on the floor, so three calls find it. `floorAt(at)` gives the place on the floor under a place on
the page, to drag a point along it, and null over the horizon or far off the machine. `floorUnder(point)` gives the place on
the floor right under a point. `showPoints(points, beside)` glides back, from the side you look from, until some
points show in what the cards leave free. `walksInto(places, tall, seconds, apart)` says what a person walks into on
the way through some places, each with the first place where they do (`walked-into.ts`): a box 45 cm wide, from the
knee to the top of the head, goes from each place to the next. A thing is a whole sub-assembly of up to 3 m, such
as a gate, and else the part. A sub-assembly that holds one of `apart`, such as what the walk looks at, never counts
as one thing.

**Section** in the stage's bar cuts the machine open, to see inside a guard or a housing. It works
as a tool with OK and Cancel, as in a CAD program:

1. Click **Section**, then click any face of the machine. The cut lies on that face, and what stands
   in front of the face is cut away. A face that leans less than 5 degrees from an axis of the
   drawing cuts square to that axis.
2. While the tool is open, the cut is a preview you can change. A double arrow on the cut, drawn
   over the machine and one size on screen, drags it along its normal: it follows the pointer at
   once and stands on a tenth of a millimetre. A card at the top middle says where it stands: on
   an axis, the axis and its place along it in millimetres, the drawing's own coordinate, which you
   can type. A slanted cut says how far it stands from the drawing's origin along its normal, turned
   to point the plus way of its first axis (**Normal**). **Flip** keeps the other side of the same
   plane, and the number stays, on an axis or slanted. The pointer button picks another face. The
   eraser removes the cut and the tool stays open, saying "No section": Done keeps it removed, and
   Cancel brings back the cut from before. A saved view without a cut does the same.
3. **Done** or Enter keeps the cut: the card and the handle go, for a clean picture. **Cancel** or
   Escape undoes everything since you clicked Section: the cut you had before comes back, or none.
   Escape in another field, or with a menu open, is theirs. **Section** while the tool is open is
   Done.

To change a kept cut, click **Section** again: it opens on the cut you have. The inside of every cut
part shows in one flat dark grey, darker than any metal, so a cut wall reads as solid and the cut
stands out.

The cut is only on this page, like the camera: a reload shows the whole machine. A saved view keeps
it for everyone (see Saved views), and Kinora can suggest a view with a cut (`cut: true`, see
`docs/ai-runs.md`).

What you see is what you click. A click, the part menu and picking a face go through what the cut took
away, to what shows behind it. Where the cut opens a part, that is the part, and its face there is the cut.
What is cut away is never in the way of what Kinora looks at. A tour shows no cut, so it leaves this out.

The stage's notes and the Section card stand in one column at the top middle (`STAGE_TOP` in
`stage-card.ts`), one under another, so "Look preview" never hides under the card.

How it works (`cut.ts`): a cut is `SectionCut` in `@kinemate/schema`, a `normal` one unit long and
a place `at` along it, in metres in the machine's own frame, as a pose is. It keeps the points
where the point times the normal is at most `at`. The stage turns it into one three.js clipping
plane, which every part's material gets as its own `clippingPlanes` (`clip` in
`part-materials.ts`). What fades is drawn in copies of those materials, which share the plane
(`cutLike` in `see-through.ts`), so it is cut in the same place. The renderer turns on local clipping
only, so the floor, the grid, the factory and the marks are never cut. While the machine is cut, the
materials are drawn on both sides, and a back face, which you only see through a cut, is drawn in the
cut's grey (`stageCut.cap` in `@kinemate/design`). That is cheaper than building a cap shape for each cut part.
The shadows are clipped too, so light falls into the cut. The handle is one more stage handle beside
the factory's (`Handle` in `stage.ts`): a press on it starts a drag that moves the cut, not the
camera. The preview takes `cut`, shows its handle only with `cutHandle`, and tells the page through
`onCut` when the cut changes on the stage itself: a drag or a view. `data-cut` is on the preview
while there is a cut, for the tests. The page keeps the tool's state in `useSection`
(`components/model/section.tsx`): the cut, and while the tool is open the cut it started from.

A cut needs its own shaders: clipped, and on both sides. Built at the first cut, they held the page
for 65 ms on the 54 MB conveyor. So while you pick the face, the stage builds them beside the page
(`prepareCut`): on stand-ins, a copy of each material as the cut draws it, on a mesh of the same
kind (`clippedStandIns`), given to three.js's `compileAsync`. The stand-ins keep the shaders built
until the model goes, so a later cut, or a view with one, is quick too. Picking a face also starts
building the search trees the pointer uses (`buildTrees`), in idle time, so aiming at the first face
doesn't wait for them.

## The floor grid

On the Model page the machine stands on a floor with a grid. The **Floor grid** switch under
**Display** turns it off, for you only, saved on this computer (`floorGrid` in settings.json).

- The lines are at real distances from the workspace's origin, in steps of ten: 100 mm squares
  inside 1 m squares, and so on. As you zoom in, the next smaller squares fade in, down to 1 mm.
  The measure under the view cube says how big the smallest squares you can see are, such as
  "▢ 100 mm".
- The floor is at the machine's lowest point. So a machine drawn above or below its own zero still
  stands on it. Another height can be picked: see [Placement](#placement).
- Under a drawing on the Design page it has squares of 2 and 5 in between too (`sheetLinesFor`). See `docs/design.md`.
- It is one flat plane with a small shader (`packages/viewer/src/floor-grid.ts`), so it costs one
  draw and two triangles whatever the zoom.
- Later work uses the same floor: a walking path or an AMR path is a line on it, and a second
  module is placed on it by its position.

## Placement

How the machine stands in the world. The **Placement** button (a turning cube) in the bar at the
bottom right opens a small menu above the bar. It has no title: a click outside it or Escape closes
it. It has three settings. An "i" says what the front side and the floor height mean:

| Setting | What it says on the right | How you change it |
| --- | --- | --- |
| Up axis | "From the file" until someone chooses | **Z points up** or **Y points up** |
| Front side | | One of the four sides, such as −Y, **Use this view**, or **Pick face** |
| Floor height | The floor's height in mm, or "Lowest point" | **Pick face**, or **Lowest point** |

- The builder's choices are saved for everyone in the module's `placement.json` (see
  [workspace-files.md](workspace-files.md)). Anyone else's choice lasts until they leave the page
  or start building, and a short note says that only they see it.
- It is the module's own data, not part of its look: a layout of many modules will read it later to
  stand each module in the line.

### Up

A STEP file doesn't say which axis is up, so Kinemate guesses from the design program that wrote
it (see [formats.md](formats.md)). A machine that shows lying down has the wrong one.

### Front

The front is one of the four sides along the floor: the axes of the drawing that are not up, such
as +X, −X, +Y and −Y with Z up. Nobody chose one, the front is −Y with Z up and +Z with Y up: the
side that already faces the workspace's front.

- **Use this view**, as "Set current view as Front" in a CAD program: turn the camera until you look
  at the side you want, then press it. The side nearest to the camera along the floor becomes the
  front. From straight above or below no side faces you, and a note says so.
- **Pick face**: click a face on the side you want. The side its outward normal points to, along
  the floor, becomes the front. A face that lies more flat than upright says so, and you can click
  again.
- The four sides above the buttons choose one directly: the same as picking a plane through the
  middle.
- When the front changes, the machine turns around the up axis so its front faces the workspace's
  front, -Y, and is framed again. The camera's start, the view cube's Front and the factory's Front
  side are all the workspace's -Y, so they follow by themselves.
- The factory's sides (Front, Back, Left, Right in its settings) are the machine's own sides, so
  they stay with it: racks behind the machine stay behind it after a new front, and nothing in
  `look.json` changes. Only the hall's size follows, because the turned machine is as long along Y
  as it was along X. The preview's `data-footprint` says the floor plan the floor and the factory
  stand around, in mm along X and Y, for tests.
- A view (the view cube, keys 1 to 6) only moves the camera. It never changes the front or the
  factory.
- How it is drawn: the group that holds the model turns around X to stand it upright, then around Z
  by quarter turns (`turnOf` in `packages/viewer/src/placement.ts`). Picking, the floor, framing,
  the part marks and the factory all work in the scene, so they need nothing more. The snapping is
  `sideToward` in the same file, with unit tests for both up axes.

### Floor

The floor, the machine's shadow, the grid, the studio floor and the factory all stand at the
machine's lowest point, as it was drawn: the cycle never moves the floor. A bolt or a wall plug that
sticks out below the feet then lifts the whole machine. **Pick face** under "Floor height"
fixes that: click the flat face the machine stands on, such as the bottom of a foot, and the floor
moves to its height. The bottom view (key 6) shows the feet from below.

- The face must be flat: it faces straight up or down, within 5 degrees. A click on any other face
  says so, and you can click again.
- The machine never moves up or down. Only the floor does.
- The round arrow takes the floor back to the lowest point.
- The height is saved in mm in the module's own drawing, along the up axis it was picked with.

### Picking a face

Picking for the front, for the floor and for the cut is one flow (`useFacePick` in
`components/model/face-pick.tsx`). The card closes, the pointer is a crosshair, a
click never selects a part, and a hint at the top says what to click. On the Motion page the timeline
stays where it is, so the tools and the chat don't move while you pick. Escape or **Cancel** stops. A
click beside the machine does nothing.

- Before the click, a marker lies on the face under the pointer (`face-marker.ts`): a see-through
  disc and a short arrow out of the face, the way it faces, one size on screen at any zoom. It is
  lime on a face that can be picked, and cool grey on one that can't, with a "not allowed" pointer
  and the hint saying why already. A pick makes it pulse once, unless you asked for less motion.
  `data-face` on the preview says `fits` or `unfit` meanwhile, for the tests.
- The stage looks under the pointer at most once a frame, in the draw loop, never on each pointer
  move, and not while a drag turns the model. The marker is not lit and casts no shadow, so moving
  it draws one picture without new shadows. Moving the pointer over the 1.3 million triangle
  conveyor while picking held 60 frames a second on the M4.

- The stage tells the page the clicked face: its height and its outward normal in the scene
  (`faceAt` in `picking.ts`). `pickedBy` in `placement.ts` turns that into a floor height or a
  front, or refuses the face.
- The normal is turned with the mesh's normal matrix, because a compressed mesh can be squeezed
  more along one axis than another. A face seen from behind is flipped to face the camera.
- The scene is the drawing in metres, turned only, never moved, so the height in the scene is the
  height in the drawing divided by 1,000.
- A face for a move made by hand (`pickFace="move"`) fits anywhere on the machine. The stage hands
  it back in the drawing's own frame, in mm (`faceAsDrawn` in `stage.ts`): its normal, the point
  clicked and the middle of the flat face it lies on (`flatMiddle` in `picking.ts`, the middle of
  the triangles of that mesh in the same plane, by their area). So a pin's end clicked near its edge
  still gives the pin's middle. `measure(paths)` on the preview's handle gives the box of some
  parts as drawn, in the same frame, for the move's middle and a belt's top.

### Rules for the saved choices

- The front and the floor were set along one up axis and mean nothing along another. So they are
  saved only together with that up axis, and a new up axis drops them (`placedAfter` in
  `packages/schema/src/placement.ts`). Choosing a front or a floor while the up axis is still the
  guess saves the guess as the choice too.
- `placedBy` fills in what nobody chose: the guessed up axis, its own front, the lowest point.

## Playing motion

`<ModelPreview motion={file}>` plays a `MotionFile` (see `docs/motion.md`). Without one, every part
stays where it was drawn. Its handle adds `setPlayhead(seconds)`, `play(speed, loop, until?)` (which
stops at `until`, such as the end of a step, or at once when you put the playhead at or past it),
`pause()` and `watchPlayhead(listener)`, which hears the time, whether it plays, how many groups have
left their drawn place, and how many things fade. The clock runs in the stage's draw loop. `onMiddles`
hears the middle and the box of each group as drawn, in mm: the middles put each group under its
nearest station on the timeline, and the boxes place what the machine carries. It hears them again
only when the model or the parts of the groups and belts change, not on each edit of the steps. The
preview box carries `data-moved` while any group is out of its drawn place, for tests. A carried thing
on its way out of the machine, or back in, fades where it stands, at full size: `data-fading` counts
the things drawn part see-through.

`motionOf` names whose cycle it is: the Motion page gives the module and its revision. A new file of
the same one and the same proposal, such as an edit, keeps the playhead where it was, and keeps
playing if it played. Anything else starts again at 0, stopped: another proposal, or another module
or revision, also when neither file came from a proposal.

The selected and marked parts keep their mark while they move. The mark is drawn once and then only
moved, and only while a marked part belongs to a group or belt of the cycle. A part has no mark while it
fades, and gets it back once it is solid again.

### Motion arrows and labels

On the Motion page the stage shows which way things move. Both are drawn from the motion, never by
hand and never by Kinora, so they follow every change of the cycle.

- **Chevrons** flow along the top of each belt, the way it carries, see-through blue with a soft
  glow, as in the product prototype. They flow all the time, as most belts run on through the cycle
  while stoppers hold what they carry: at the cycle's pace while it plays, slower at 0.25×, and on
  while it stands, so you always see which way each belt carries. While it stands they draw a
  picture at most every 33 ms, like the selected part's blink, and stay still for someone who asked
  for less motion or on a computer with no graphics chip. A belt flows at its speed, or one and a
  half chevron spacings a second when it has none. A belt on a lift carries its chevrons along. They
  lie on the belt, glow and all, so what rides on it or stands over it, such as a pallet or a rail,
  covers them.
- **An arrow** stands along each long slide or turn while it moves at the playhead, in the same
  blue, drawn over the machine. A turn's arrow goes round its axis at its middle's distance. A turn
  about its own middle or close to it, such as a table or a lever held near its middle, goes round at
  half its box across the axis, corner to corner, just outside its parts. An arrow is as thick as suits
  the camera's distance, but at most 4% of the size of what moves (`thickOf` in `move-arrow.ts`), so a
  small lid or gripper is not hidden under its own arrow. It never gets thinner than 0.4 of what suits
  the camera, so it can still be seen. The chosen step's arrow follows the same rule. Long means its
  middle (or, close to the axis, its arrow) travels at least a tenth of the machine's
  longest side (`LONG` in `stage.ts`), such as a shuttle; a stopper's short stroke gets none. The
  chosen step keeps its own arrow, whatever its length, so its group gets no second one.
- **Each belt or group's choice**: a row's menu on the timeline has **Arrow**. A belt's has Always
  (the rule, ticked at first), Stops or Never: Stops is for a belt that stops between runs, whose
  chevrons flow only while the playhead is in one of its runs. A slide's or turn's has Auto (the
  rule), Always or Never: Always shows the arrow on a short move too. Never hides a belt's chevrons
  or a group's arrow. Only Stops, Never and a group's Always are saved: the rule needs no entry. The builder chooses, for everyone: it is saved in look.json
  (`arrows`), with Undo, and the preview takes it as `arrowChoices`.
- **Labels** name each belt, each group that moves on its own and each station, as small tags in
  the pins' colours (`createLabels()` in `pins.ts`, the same marker layer as the pins). A label that
  would cover another steps up above it, and a thin line leads back to its point. So does a pin that would
  cover another pin.

`createMotionArrows()` in `motion-arrows.ts` draws the arrows. The blue is `stageArrow` in
`@kinemate/design`, the one place besides the view cube that uses blue. Under **Display** on the
Motion page, **Motion arrows** (on at first) turns them on and off, with a size under it: Small (half
the size that fits each belt and move), Medium (0.7 of it, the default) or Large (the size that fits). **Labels** (off at first) turns the labels
on. All three are for you only, saved on this computer (`motionArrows`, `arrowSize` and
`motionLabels` in settings.json). The preview takes them as `arrows` (a size, or null for off) and
`labels`.

`coveredBottom` is how many pixels along the box's bottom lie under a card, such as the timeline:
the model is framed in the free part above it, as beside the side cards.

## The panels

Three panels stand beside the 3D view: **Parts**, the details of what you chose (**Part** on Model,
**Step** on Motion, or **Motion** while you add or edit one, **Look** on Look) and **Chat**. Each stands on the left, on the right, or floats:

- Drag a panel by its title, or by its upright name on the strip. A box shows where it lands: a whole side,
  the top or bottom half of a side, or beside another panel, where they share a place and you switch between
  them. Anywhere else it floats. Escape puts it back, and so does letting go over the strip its name is on. A
  right-click on the title or the name lists the same places.
- Drag a side's edge for its width, and the line between two halves to share the room. A double-click
  sets either back. The button at the end of a title folds the side to a strip of upright names.
- **Settings › Appearance › Panels** and the Display card have three ready-made layouts: **Both
  sides** (the first one: Parts on the left, the rest on the right), **Floating** and **Right side**.

Where the panels stand is saved on this computer (`panels` in settings.json); widths, the halves and what
is folded stay in this browser. **Text size** (`textSize`) makes the words in them one pixel bigger. In a
window under 1080 px wide they all float, and on a phone they are drawers.

The rules, such as what a drop does, are in `components/model/panels.ts` (no screen in them, with tests).
`use-panels.ts` keeps the state, and `panel-frame.tsx` draws it. The 3D view lies under everything: the stage
tells it how much is covered (`covered`, `coveredRight`, `coveredBottom`), so Fit and the first
picture keep the machine in the free part, and the camera glides along as a side opens.

A page that has no use for one of the panels names it in `lacks` of `usePanels`: the compare page has no chat.
It takes no room there and keeps its place on the other pages.

## The compare page

When a newer STEP file waits, **Compare** beside it opens both files in one 3D view (`<ComparePreview>`, drawn
by `compare-stage.ts`). Nothing is saved there: the module stays on its file until **Update to rev02**. What
changed, and what is asked, comes from `keepWork` (see "Keeping your work" in [geometry.md](geometry.md)). Its
screens are in `components/compare/`.

There are three views:

- **Overlay:** both files on top of each other. What is the same is drawn once, from the newer file. The old
  place of what changed is a pale ghost.
- **Slider:** the older file at the left of a line you drag, and the newer one at its right.
- **Side by side:** a half for each. The list becomes a table under them, and you answer in the table.

In the other two views the list stands where Parts stands on the other pages, and the card of the change you
chose where the details stand (`changes-panel.tsx`, `change-card.tsx`). So both follow the layout you picked.
While they float in a narrow window, the list folds as long as a card is open. On a phone the list is a drawer.

**Any two STEP files.** The same page shows any two files of a module beside each other, with their numbers in its
address (`compare?from=rev01&to=rev02`). **Compare** on a version of another file, on another file in the list of STEP files,
and in the menu of the module's name lead there. The two menus after the module's name (`file-pair.tsx`) choose other
files. It is only to look at: `compareRevisions` in `packages/geometry` carries no work over, so nothing is asked and
every change is in the list. The file in use beside the one that waits is always the page with the update.

A question's card ends with **Ask Kinora** (`ask-kinora.tsx`). She says what she would answer and why, and **Accept**
makes it yours. Another answer that changes the question makes her reply go. See "One question of the compare page" in
[ai-runs.md](ai-runs.md#one-question-of-the-compare-page).

### Its colours

The machine is plain clay, and only a change has a colour: amber for moved and for a new shape, green for added,
red for removed (`stageCompare` in `@kinemate/design`).

- With nothing chosen, each change has half of its colour. The one you choose gets all of it, and the others
  step further back (`PALE` in `compare-parts.ts`). Only the strength and the light of a colour change, never its
  hue: amber mixed with the grey of the clay turns pink.
- The four sums over the list are switches. One leaves its colour to its own kind (`only`), and the list shows
  only that kind. A question always stays: it waits for an answer.
- **Hide** beside the unchanged parts takes them out of the view (`hidesSame`).
- What is glass on the other pages, by the look or by its CAD colour, is see-through here too (`seeThroughIn`), casts
  no shadow, and a click goes through it. Without that a closed guard is a grey box with the change inside. The
  helper says which material each part has in both files (`materials`), because its name can be another one in the newer.
- What changed behind something solid shows through it, flat and faint, and in more of its colour once you choose it
  (`throughAll`). In Overlay the ghost already stands beside the new place of what moved, so of the older file
  only what is gone shows so.

### Its numbers and tags

A question has a number on its parts, and a change a small tag such as "Removed" (`pins.ts`). Two of them never
lie on each other, also when both mark the same place:

- The tags come first, then the numbers. One that would cover another steps straight up, just over it, and a
  thin line leads back to its point, behind what it passed. With no room above it steps down (`stepUp`).
- All marks of one picture share one list of taken places (`taken` of `draw`), and so do the two halves of the slider.
- It stays away until it has 8 px of room, so it never flickers while the view turns. The step is a short glide in
  CSS, so the 3D view draws nothing more for it. There is no glide when the computer asks for less motion.

### Its dimensions

In Overlay, the change you look at has a dimension on the machine, as on a drawing (`compare-measure.ts`). It
says how far a part went, or its new length with the old one under it. `measureOf` in `compare-words.ts` picks
what to measure, and each line takes its length from the two models, so a line and its number always agree. Only
a length the new name says too is written as there: a tray called L4050 whose wires make it 4,054.5 mm long says
4,050 mm.

- A move along the floor is measured over the top of the part, from the side it left. A move up or down is
  measured beside it, at its top, where nothing hides it.
- Several equal parts that moved alike, such as two stops, get one line, on one of them. The helper says which
  one and where it is now (`pair` of a `ChangeLine`): the parts have other numbers in the newer file, so their
  names never say it. With no `pair` there is no line, and a small tag says how far they went.
- A slanted move, a turn and a part with no other length have no line. A small tag says what became of them.

## Transparency

**Transparency**, under **Display** on the stage and in Settings › Appearance, is one setting saved
on this computer (`seeThrough` in settings.json). The Display card's switches live in one store,
`SavedChoices` in `components/saved-choices.tsx`, filled from settings.json when the page is sent. Off, the frosted menus and cards and the
see-through notes over the 3D view, the panels at its sides and the view cube turn solid at once (`data-solid` on `<html>`, set before the page
is sent). Their blur is drawn again with every picture, so turning it off helps when the view feels
slow.

## The counters

Under **Display** on the Model page, **Frame rate**, **Draws** and **Triangles** are three
switches, for you only, saved on this computer (`counters` in settings.json). What they show sits on one line under the view cube, after the floor
grid's square, with a dot only between two measures (`readouts.tsx`):

```
▢ 100 mm · 60 fps · 260 draws · 2.5 M triangles
```

- **fps**: pictures a second over the last half second. It says "idle" while the model doesn't
  move, because then nothing is drawn.
- **draws**: orders to the graphics chip for one picture, shadows included. Fewer is faster. While
  only a selected part blinks, the shadow is not drawn again, so the count is lower.
- **triangles**: what one picture holds, shadows included, shortened to "2.5 M" or "84 K".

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

The cut, on 2026-12-16 (Section, aim at a face from above for 1.5 s, click, then turn while cut):

| File | Aiming | First cut shown after the click | Longest task at the first cut | Turning while cut |
|---|---|---|---|---|
| Test conveyor | no task over 50 ms | 14 ms | none over 50 ms | 60 fps |
| Real conveyor, 54 MB STEP | no task over 50 ms | 36 ms | none over 50 ms | 60 fps |

Before the shaders were built while you aim, the first cut on the 54 MB conveyor took 88 ms, with
one 65 ms task. Aiming within 1 s of clicking Section, before the search trees are all built, can
still hold the page about 160 ms on the 54 MB conveyor, as the first click on a part always could.

### The Motion page on a long line

On 2026-12-18, on a palletizing cell of 10,264 parts, 582 shapes and about 7 million triangles, with
733 steps, 72 moving groups and 49 carried pallets. Apple M4, a 1440 × 900 window, with the
graphics chip, page frames a second:

| Quality | Turning, before | Turning, after | Playing, before | Playing, after |
|---|---|---|---|---|
| Standard | 4 fps | 100 fps | 2 fps | 80 fps |
| High | | 100 fps | | 73 fps |
| Ultra | | 100 fps | | 54 fps |

- **It was the processor, not the graphics chip.** The page worked the whole cycle out again on
  every render (`followOf` in `use-showcase.ts`), and it renders on every frame while the cycle
  plays or the camera turns. Working the cycle out checked every pair of carried things at every
  step's end for a clash: about 860,000 checks, 540 ms each time. So no quality setting helped.
- **What changed:** the tour works the cycle out once for each cycle. `placesOf` works out the
  clashes and the pins' trouble only when they are read; only Kinora's words read them. The clash
  check places each thing once a moment, not once for each other thing: 62 ms, with the same
  answers. `piecesOf` finds the pieces of a sub-assembly once, not on every frame.
- **What was left was the graphics chip.** While the cycle plays, the shadow is drawn again in every
  picture: 1,255 draws and 14 million triangles, twice what one still picture held.

On 2026-12-24, the same cell in a window of the desktop app's kind (Electron), 1900 × 1000 on a plain
1920 × 1080 monitor of 100 Hz. Old and new took turns, two rounds, while other programs kept the Mac
busy (a load of about 6), so read how much better it got, not the numbers alone:

| Page frames a second | Before | After |
|---|---|---|
| Playing the cycle | 33 to 34 | 46 to 48 |
| Turning the camera | 41 to 43 | 59 to 60 |
| Turning while it plays | 30 to 31 | 38 to 45 |
| Dragging the edge of a side | 10 to 11 | 42 to 44 |
| Dragging the timeline's edge | 6 | 78 to 82 |
| Resizing the window | 22 | 64 to 81 |

- **A picture holds half as much:** about 632 draws and 3.7 million triangles while the cycle plays,
  with simpler shapes for what is far away and few shapes for the shadow.
- **An edge you drag no longer makes the browser work the whole page out again.** The slowest frame
  while you pull the timeline's edge was 220 ms, and is 40 ms now.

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
above, not measured). **Display → Hide small parts** helps there. Drawing fewer parts by
itself while the model moves isn't built.

The CI test "opening the model never holds the page still for long" guards this: it opens the test
conveyor and fails when the page stands still for more than 1.5 s at a time. CI's computers are
about three times slower than this Mac, so the reflections alone would fail it there.

The processor draws with every core. A machine that moves by itself, such as the film in the Share window or a
cycle that plays, was drawn as often as the screen allows, and the rest of the computer waited for it. So the view now
rests after each picture for as long as the picture took (`createRest` in `packages/viewer/src/pace.ts`), and starts no
picture while the last one is still being drawn. Under your hand it never rests, and a canvas that is empty or holds another
picture, such as a shot's small one, gets the view back with the next frame. With a graphics chip nothing changed.

Measured on 2026-12-30 on GitHub's Windows computers (4 cores): the film of the test conveyor open in the Share
window, then the page reloaded. 24 times each way, the two ways taking turns:

| | Without the rest | With it |
|---|---|---|
| All cores busy | 99 to 100% | 61 to 88% |
| Page reloaded after, middle one | 8.4 s | 0.3 s |
| Page reloaded after, slowest | 67.7 s | 0.5 s |

## After the Look work and its review

Measured on 2026-12-11 with `pnpm e2e:local`, same Mac, same window. Before is the Look work as it
was built, after is the same work after its review and clean-up. Three runs a side (five for the
546 MB sample with the chip), the two sides taking turns, half the time each side first. Each cell
is the middle run, before → after.

With the graphics chip:

| File | Shown after clicking Model | Longest task while opening | Turning | Zooming | One picture |
|---|---|---|---|---|---|
| Test conveyor | 309 → 301 ms | none → none | 61 → 61 fps | 60 → 60 fps | 52 draws, 103,132 triangles |
| Real conveyor, 54 MB STEP | 372 → 350 ms | 57 → 50 ms | 61 → 61 fps | 60 → 60 fps | 258 draws, 2,528,844 triangles |
| Sample, 546 MB STEP | 419 → 445 ms | 83 → 93 ms | 61 → 60 fps | 60 → 58 fps | 264 draws, 25,288,404 triangles |

Without a graphics chip (`KINEMATE_NO_CHIP=1`):

| File | Shown after | Longest freeze while opening | Turning | Zooming | One picture |
|---|---|---|---|---|---|
| Test conveyor | 1.08 → 1.08 s | 0.69 → 0.69 s | 52 → 50 fps | 55 → 49 fps | 27 draws, 51,568 triangles |
| Real conveyor, 54 MB | 1.87 → 1.97 s | 1.02 → 1.07 s | 13 → 12 fps | 13 → 12 fps | 133 draws, 242,153 triangles |
| Sample, 546 MB | 1.37 → 1.44 s | 0.57 → 0.57 s | 10 → 13 fps | 5 → 5 fps | 136 draws, 2,421,494 triangles |

How to read these numbers:

- **The review changed nothing you can measure.** Every picture holds the same draws and
  triangles before and after, and each difference is inside the spread of the runs. The 546 MB
  sample's 419 → 445 ms, for one, comes from runs of 413 to 429 ms before and 415 to 462 ms after.
- **One number moves for a reason that is not work.** Without a chip, the longest freeze while
  turning the test conveyor went from 72 to 91 ms in five runs of six. A browser trace shows why:
  without a chip, the browser copies each 3D picture back before it shows the page, and two of
  those copies (37 and 16 ms) now land in one page update instead of two. The work is the same,
  69 ms after against 72 ms before. It only crosses the 50 ms line that counts as a long task.
- **Without a chip the real conveyor turns at 12 to 13 fps here**, against 16 to 23 fps in the
  measurements above. Those were taken before the Look work, on another day with other programs
  running, so this table can't say whether the Look work or the day made the difference.
