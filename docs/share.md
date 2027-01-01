# Sharing a machine

**Share**, at the top right of a module's stage, saves the machine as one file: an HTML file or a video.

Whoever gets the HTML file opens it in a browser: no Kinemate, no account and no internet. They can turn
the machine, zoom, play its cycle and pick a saved view. They can't change anything. The video is an MP4
that plays anywhere. See "The video" below.

The HTML file is in its reader's own language: the first one their browser prefers that Kinemate speaks, else
English. The machine's name and the views' names stay as you wrote them. A video keeps the language you
recorded it in. See [languages.md](languages.md).

Anyone who can open the workspace can share, also someone who only views. It changes nothing in the
module. The file goes into the workspace's `exports/` folder, and never over an older one: a name that
is taken gets a number, such as "Conveyor v003 2.html".

## What you choose for the HTML file

| Choice | What it does | At first |
|---|---|---|
| Version | The module as it is now, or a saved version | What the stage shows |
| Visual style | Shaded, Outline or Realistic (see [viewer.md](viewer.md#visual-style)). The one of the Look page is marked; an HTML file stays live, so Ray traced goes out as Realistic. A computer with no graphics chip shows the file shaded | The Look page's |
| First view | The view the file opens on | The whole machine |
| Motion | The cycle, with its player | On |
| Cycle | Only for a machine with several: all of them, or one | All |
| Saved views | The views you saved, with their names | On |
| Fasteners | Off, their shapes stay out of the file | Off |
| Watermark | "Made with Kinemate", small in a corner. It opens Kinemate's page | On |
| Leave out | Parts that stay out of the file: none, those that the main tour hides in the whole tour, or those you hid for yourself in the 3D view | Hidden in main tour |
| Autoplay | The cycle runs as soon as the file opens | On |
| Background | As on the Look page, or nothing | From Look page |
| Colours | The customer's own light or dark, or always one of them | Viewer's system |
| Detail | Full, or the simpler 3D model, within 3 mm of the real one | Full |

Autoplay, Background, Colours and Detail stand under **Advanced**, which is folded at first. The version, the cycle, the first view and the
file's name belong to one machine. The rest is kept for the next file, in `share` of `settings.json`.

**A machine with several cycles** goes out with all of them. The file then has a switch over its player, or a menu when the
names are too long to stand side by side, and your customer sees those names. A cycle with no steps has no player, but the
switch stays. "Hidden in main tour" means the main tour of the cycle the file shows first. Another version has its own cycles,
so the choice starts anew with it.

A video shows one cycle. It starts with the one that is open on the timeline, and you can choose another.

**Choose one cycle** and the file says nothing of the others: no name, no step, and no belt or moving group that only they use
(`playedAlone` in `packages/share`). It keeps what the chosen cycle needs, also what rides on a belt or follows it (`neededBy`,
see "Several cycles" in `docs/motion.md`). So which other parts move, which way and how far is not in the file. The parts
themselves are still in the 3D model, and stand still. When the chosen cycle was deleted since, such as in another window, no
other one goes out in its place: the file isn't made, and you choose again (`cycleGone`).

**Leave out** says how many parts each choice leaves out, and lists the parts by name under the one you chose. It works
for a machine with no motion too: hide parts in the 3D view, then choose **Hidden in 3D view**. What you hide only while
you work goes along unless you choose that. With nothing hidden anywhere, the row is off and says **Nothing**. The choice is
kept for each module, by this browser, beside the parts you hid (`useLeaveOut` in
`apps/web/src/components/share/use-leave-out.ts`): what you leave out of one machine says nothing about another.
With another version, the paths you hid count for that version's STEP file: a part it doesn't have is not on the list.

The picture in the window is the customer's own page, small, in the shape of the window's left side. It
holds the simpler model with every part, so each choice shows at once. The parts that stay out are only hidden there: this
picture never leaves your computer. It takes no clicks there. The
window keeps its size when **Advanced** opens: only the choices scroll. The file's name stands at the
foot, beside **Save file**, and so does how far a file is and where it went.

## The video

| Choice | What it does | At first |
|---|---|---|
| Version | As for the HTML file | What the stage shows |
| Cycle | Only for a machine with several: the one the video shows, with its tours | The main one |
| Visual style | Shaded, Outline, Realistic or Ray traced, its own choice. On a computer without WebGPU and a newer graphics chip, Ray traced is off with its reason, and a saved Ray traced choice falls back to Realistic without changing what is saved. With no graphics chip at all, the menu is off and the video is shaded | The Look page's |
| Camera | One of the showcase tours, each with its length, the start view or a saved view | The main tour |
| Tour speed | How long each shot is: 1.5 times as long, usual, or 1.5 times as short. The machine keeps its own speed | Normal |
| Skip time without a shot | Leaves out what no shot of the tour shows. Off, the camera stays on the shot before | On |
| Length | In place of the speed, for a camera that stands still: the cycle 1, 2 or 3 times (loops) | 1 loop |
| Shape | 16:9, 9:16 or 1:1 | 16:9 |
| Fasteners, Watermark | The same choice as for the HTML file | Off, on |
| Background | The same choice as for the HTML file | From Look page |
| Colours | Light or dark | The theme you look at |
| Resolution | 1080p or 4K: the pixels along the short side | 1080p |
| Frame rate | 24, 30, 60 or 120 pictures a second | 60 |
| Quality | Only for Ray traced: Good (8 rays a pixel) or Best (24) | Good |

The last four (five for Ray traced) stand under **Advanced**. The camera belongs to one machine. The rest is kept in `video` of `settings.json`, and what both formats have in `share`. Switching to Ray traced keeps the frame rate you chose.

The picture in the window plays the video itself, small (live as Realistic while Ray traced is chosen, because a ray traced film can't play live; while recording Ray traced, it shows each newest finished picture). With a camera that stands still you frame the
shot there: drag to turn, right-drag to move, scroll to zoom. **Reset framing** goes back.

**The tours** are the module's own (see "The showcase tour" in [motion.md](motion.md)). One with no shots yet is left out
(`camerasOf` in `film-plan.ts`). A tour names steps, groups and views by their ids, so what a video is filmed from
(`filmPlayback` in `packages/share`) keeps them, unlike the HTML file: it never leaves this computer. A tour made from
the motion is the one you see on the Motion page, but its cuts are found anew for the video's shape, so it can be a
little longer or shorter. A video leaves out what its tour hides, shot by shot (see "Hidden parts" there). With another
camera it leaves out only the fasteners. So the video has no **Leave out**.

**How it is made.** A `FilmPlan` (`film-plan.ts` in `apps/web/src/components/share/`) says what the video
shows at each second: where the cycle stands, where the camera is, which parts are see-through and how
dark a fade is. The preview plays it, and `recordFilm` (`record-film.ts`) draws it picture by picture, so
both are the same film. Each picture is drawn for its own moment, however long that takes: a slow computer
makes the same smooth video, only later. The 3D view does this in `film(width, height)`, see
`docs/viewer.md`. At 1080p with a graphics chip each live picture is drawn twice as big first, so thin lines
stay clean. A ray traced film skips resizing the WebGL canvas (`webgl: false`) so 4K never allocates a second
large buffer beside WebGPU, and copies each finished WebGPU picture in the same task as it is drawn
(`onDrawn`) so Safari can't empty the canvas first.

**Ray traced time and hint.** A ray traced film can take an hour or more, so the foot shows a rough time
("about …") beside length, size and file size. One second after the last choice, `estimateRaysFilm` traces
three spread moments (15%, 50% and 85%) on the same ray tracer that recording will reuse (`FilmPreview`),
drops the first picture's setup and caches warm seconds per picture for that scene, resolution and quality.
Changing frame rate, speed or cycles updates the time at once. While recording, the time left follows a
moving average of the newest pictures so a hot, slower graphics chip stays honest. The tracer is freed as
soon as the style leaves Ray traced, the tab changes to HTML, or the window closes. When a film is
estimated over 30 minutes, one link stands under the foot for the single setting change that saves the most
time ("Use 24 fps: …", "Use 1080p: …" or "Use Good: …"), or nothing when none helps enough.

The browser packs the pictures as H.264 with its own encoder, and `mediabunny` writes the MP4. When this
browser or computer can't make the size and rate you chose, the window says so and **Save video** is grey.
Then the whole video goes to the helper once (`share/video`), which writes it into `exports/` like any
other shared file.

While it records, a click beside the window does nothing. In the first 15 seconds, **Cancel**, X and Escape
stop the recording at once and leave no file. Once the finished pictures took 15 seconds or more, all three ask
in the foot (**Stop recording?**, showing the time spent) so a stray click never throws work away; Escape
answers **Keep going**, and closing the tab also warns.

Safari freezes a page that is out of sight, ten seconds after you leave it. When the page wakes, Safari finds
a drawing half done, takes its graphics program for stuck and ends it, and the video with it ("Encoding task
did not complete"). So in Safari the recording rests while the page is out of sight, with nothing half done,
and goes on when you are back. Other browsers record live styles in the background, but a ray traced film's
denoiser schedules tiles on timers that hidden tabs slow down, so the window tells you to keep the page
visible while ray tracing in every browser. When a recording does break off, or the graphics chip stops
responding or is lost, the window says so in plain words.

Measured on a Mac with an Apple M4 in Chromium, 1080p unless it says 4K:

| Machine | Video | Time to make | Size |
|---|---|---|---|
| Test conveyor | Tour, 42.8 s at 60 | 24 s | 97 MB |
| Test conveyor, 4K | Fast tour, 31.5 s at 60 | 32 s | 279 MB |
| Test conveyor, 4K | Fast tour, 31.5 s at 120 | 64 s | 489 MB |
| Palletizing cell in a factory | Tour, 58 s at 60 | 103 s | 140 MB |

The window's "up to … MB" comes from the bits a second it asks for (`formatOf`). With a camera that stands
still, most of the picture stays the same, and the file gets far smaller: 4.3 s of the test conveyor took
0.5 MB.

A video holds pictures only: no STEP file, no 3D shapes and no names.

## What is in the HTML file

| Part | What it is | Where it is made |
|---|---|---|
| Player | The program that draws the machine, and its styles. Every file carries its own copy, so an old file keeps working | `apps/web/share-player`, built into `.share-player/` |
| Playback | How the machine stands, moves and looks, as JSON | `playbackOf` in `packages/share` |
| Model | The 3D model, packed with gzip | `modelForSharing` in `packages/share` |
| Room | One photo that lights the machine, only when its light uses one | `readPlayer` in `packages/share` |

`shareMachine` in `packages/share` makes the page from these. `openMachine` in `packages/workspace` reads the
machine first. A teammate may save while it reads, so
it reads twice and tries again until both reads agree.

`saveExport` writes the page under another name first. A save that fails or is stopped leaves nothing,
and the next save clears what a computer that stopped halfway left.

The page itself is `CustomerPage` in `apps/web/src/components/share/`. It uses the web app's own 3D
view, buttons and styles, so both look the same.

## What stays with you

`Playback` in `packages/schema/src/playback.ts` is a list of what goes out. Anything not on the list
stays, also a field that someone adds to `motion.json` or `look.json` later.

These never go into the file:

- the STEP file
- folder paths and the names of people
- why Kinora thinks a part moves, and how sure it is
- approvals, notes and the chat
- when you saved a view, and a background you chose before the one that shows
- see-through parts you did not accept

**Names** are replaced by short codes, in the model and in the playback alike: those of parts, belts,
moving things, stations and steps. Customers' drawing numbers and suppliers often stand in them.

Only two kinds of names go out: the machine's own name with its version, and the names of saved views,
because the customer picks a view by its name.

**The fasteners and parts** you leave out are really gone, not only hidden: no shape, no place, and no code in any
list, also for one bolt of many that share a shape. A hidden sub-assembly takes all in it along. The hidden parts are
those of the main tour's whole list, or the paths you hid yourself (`leftOut` in `packages/share`). What only one shot
hides, or another tour, stays in: the file shows no tour, so it has no shots.

Where a carried thing stops is worked out from its size. So when a thing that moves gets smaller without the parts that
stay out, the file says how big it was: the six numbers of one box round the whole thing (`box` of a `PlayedGroup`).
Then every stop is where it was before. This is what still goes out about such parts:

- that box, which says how far the thing reaches, but not which part does, or what it looks like
- the moves of a group that is hidden whole, with its box when it carries something or is carried
- a saved view that was framed on a hidden part, with its name and where its camera stands

When nothing would be left, **Save file** is off, and the window says why.

The file holds the full shape of every other part, and people can take the shapes out. Share it only
with people who may see the machine.

## What the file may do

The page has a strict security policy. It may run only the player's own program, which it names by its
SHA-256, and it may load nothing from any address. So it can't send anything either. The watermark is a
plain link: it opens only when someone clicks it.

A machine's name is written as plain text, never as HTML, so a name such as `<b>` shows as it is.

A website may show the file in a frame, such as a page of an intranet. The machine shows and plays there as it
does by itself, and the file never looks at the page around it. Only the preview in the Share window does, for
the app's language and your choices. Its address ends with `PREVIEW_MARK`, so its page knows where it is.

A page that lays a bar over the top of the frame says how high the bar is, in pixels, at the end of the file's
address: `machine.html#top=56`. The name and the buttons at the top then stand under it, and the machine still
fills the frame. The page may change the number at any time. In the file's own full screen it doesn't count.

## Size and browsers

Measured on a Mac with an Apple M4. The player is about 1.9 MB of every file.

| Machine | Model | Shared file | With Smaller file |
|---|---|---|---|
| Test conveyor | 0.1 MB | 1.9 MB | 1.9 MB |
| Palletizing cell | 5.4 MB | 4.3 MB | 2.7 MB |
| Full line | 17 MB | 11 MB | 5.4 MB |

Writing the full line took 0.5 s. With the network off and no graphics chip, it opened in about 5 s in
Chromium, and the palletizing cell in under 4 s. The test conveyor opened in about 1 s in Chromium, and in under 1.5 s in Firefox and in Safari's engine, also at a phone's size. Real phones,
and the preview inside a mail program, are not checked yet.

Many mail programs refuse a file over about 18 MB. The window says so before you save one.

An iPhone has no full screen for web pages, so that button is not there.

## Changing it

- `node share-player/build.mjs` in `apps/web` builds the player, in about a second. `pnpm dev` and
  `pnpm build` run it first. With `--sizes` it lists what takes the most room.
- The player has styles only for what it uses. A part of the page that makes a style or a program of
  its own is refused by the security policy, so check a saved file's console after adding one. See
  `main.tsx` and `no-eval.ts`.
- The video and its preview get the parts' own names (`filmPlayback` in `packages/share`), because they
  never leave this computer. Never use that playback for a file that goes out.
- To send one more thing out, add it to `Playback` and to `playbackOf`, then to `CustomerPage`.
- When an older player would show a newer file wrong, raise `format` in `Playback`.
- The browser test (`apps/web/e2e/sharing.spec.ts`, area `@sharing`) saves a file, opens it with no
  internet, and looks for private words in it. Another one records a short video and counts its pictures.
