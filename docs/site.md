# The website

`apps/site` is kinemate3d.com: the home page, the Library, and the pages that say what is still to come.
Next.js builds it into plain files, so any file host can serve it. There is no server, no cookie and no
tracker, and no page asks another website for anything. It speaks English and simplified Chinese.

## Run it

| Command | What it does |
|---|---|
| `pnpm --filter site dev` | The site at <http://127.0.0.1:3550/>, fresh after each change |
| `pnpm --filter site build` | Builds it into `apps/site/out/`, then looks for dead links and missing files |
| `pnpm --filter site start` | Serves `out/` at the same address, as a file host does |
| `pnpm --filter site fonts` | Makes the small font files anew, after a title got a new sign (see below) |
| `pnpm --filter site lint` | Lint, and a check for styles that nothing uses |
| `pnpm --filter site e2e` | Browser tests of `out/` in Chromium, Firefox and Safari's engine. Build first, and run `pnpm --filter site exec playwright install` once |
| `pnpm --filter site smooth` | Measures how smoothly the served site scrolls and changes, beside an empty page. By hand, on a computer that does nothing else |

`.github/workflows/site.yml` runs the build, the lint and the tests on GitHub, one job for each browser, only when the site or something
it uses changes. A new import from the app belongs in its list of `paths`.
It puts nothing online. The app's own checks and installers never build the site: `pnpm build` leaves it out.

## Where things are

- `src/site.ts`: the version the download buttons lead to, the addresses, and where the media come from.
  After a release, change `VERSION` here once its files are on GitHub.
- `src/shared/navigation.ts`: the menu, and the links at the foot of every page.
- `src/app/(en)/(home)/` and `src/app/zh/(home)/`: the addresses, a few lines each. They only say which page and which
  language. Each group has a layout and styles of its own, so the docs can come into `(en)/docs/` and `zh/docs/` with
  theirs, and neither reaches the other. The pages at `/docs/` that say "Coming soon" go then.
- `src/sections/<name>/`: one folder for each part of the page. `<name>.tsx` is its HTML, drawn while the
  site is built. `<name>.css` is its style, `<name>.ts` what moves in it, and `words.ts` its words in both languages.
- `src/shared/`: what several parts use: colours and recipes (`styles/`), light and dark (`look/`), the
  pinned scroll (`scroll/`), clips (`video/`), the big keys (`key/`), the timeline and the live 3D view.
- `src/page/`: the pages themselves, what stands round each, its first script, and `startPage`, which starts what moves.

The moving parts are plain TypeScript, not React: they start once, when the page is there. Without
JavaScript every word, picture and download still works.

Light or dark follows the visitor's system until they press the button. Then the browser keeps their choice, and the
first script reads it before anything is drawn (`src/shared/kept.ts`).

The 3D view is `@kinemate/viewer`, the same as in the app, and loads only when somebody turns a machine.

**A section of one window** is `CalmSection` (`src/shared/section/`). Its title and its picture come and go at different speeds.
It scrolls by like the rest of the page, and a link lands with the section in the middle of the window (`placeOf` in
`src/shared/scroll/glide.ts`). The big numbers (`BigNumber`) count themselves, in the order of `src/page/home-page.tsx`.

**Glass** is the class `glass` (`src/shared/glass/`), and every pane on the page is made of it. A pane says only what is its own: how
solid its veil is, how wide its edge is, how far that bends, how soft its middle is, and its corner. In Chromium `startGlass` gives each
pane a filter that bends what lies behind its edge, once the pane comes near. Everywhere else, and on a weak computer, the same pane is
softer and doesn't bend. It is solid for somebody who asked their system for less transparency.

**What moves with the mouse** uses `drifts` (`src/shared/drift.ts`), and only on a strong computer with a mouse. `power()`
(`src/shared/power.ts`) says what a computer can do, and `onWeak` when it turned out slow. To see each way, add `?power=strong`,
`?power=weak` or `?power=none` to the address.

**The other shared parts**: `markIn` (`src/shared/mark/`) is the mark that glides to the chosen one of some buttons. `dots`
(`src/shared/dots/`) is the field of dots behind a key, and its waves. `comesUp` (`src/shared/section/title-up.ts`) brings up a title
with the scroll. `softly` (`src/shared/softly.ts`) lets numbers follow others a little late.

**Smooth first.** The page keeps up with the screen in every browser, and an effect that can't gives way. What that asks of each part:

- The browser scrolls by itself. Nothing takes the wheel over, and nothing snaps.
- What only comes and goes at a speed of its own, such as a big number, a title or a stage, uses `moves` (`src/shared/scroll/moves.ts`). It runs on
  the browser's own timeline, so it keeps up even while the page is busy. Firefox has none, and there the page writes the same places.
- What CSS can't say, such as the flight into the laptop, uses `follow` or `onScroll` (`src/shared/scroll/follow.ts`). In each picture all parts read
  first, and then all write. So a part gives back a function that writes, and never reads in it.
- While the page moves, a part with much in it only gets a `transform` and an `opacity`. No size, and no variable: each thing in it would work out its
  style anew. So does `inert`, and `visibility` in Safari. What needs such a write gets it once, with `onStand`, when the page stands.
- Write only what changes: a text with `say`, a mark on a list with `pointsTo`, `toggleAttribute` in place of `setAttribute`.
- What moves keeps a move of 0 at its place (`moveDown`). A `transform` that comes or goes makes Safari lay out all that is in it.
- A mouse that stands over a moving page is no mouse that moves. What follows it asks `scrolls` first.
- Nothing is painted anew while the page moves. Even a small thing that is, such as the lines of the scale at the left, must pass the graphics chip first, and
  the page's script waits for that: 133 ms at worst. So what changes with the scroll is a layer of its own (`will-change: transform` or `opacity`),
  painted before it comes in sight, and only moves or fades. What isn't there yet has an opacity of 0.002, since a browser leaves out what has none.
- What plays by itself starts only once the page stands (`scrolls` in `src/shared/scroll/follow.ts`).
- What goes to the graphics chip in pieces, such as the sharp desk, starts as soon as the page is there and waits while it moves (`stands`, there too).
- Each pane of glass that bends costs the graphics chip a picture of its own, in every picture of the page. So its filter has as few steps as it can, and a
  pane that only flies past, or that nothing stands behind, is a `glass-shut` too.
- Never add a `<style>` to a page that somebody looks at: Safari draws the whole page anew.

**Heavy things** are films, large pictures and drawings. `src/shared/heavy.ts` decides about all of them, and no section has rules of its own:

- **Near** (one and a half windows away, both ways): its files load, and its first picture gets ready.
- **In sight**: it plays. Only one thing plays at a time (`src/shared/one-at-a-time.ts`).
- **Far**: it rests and stays ready, so nothing is made twice. On a weak computer and on a phone, a film three windows away is given back.

They get ready one after the other (`inTurn`), and none while the page flies past. A new film also waits until the one that plays is out of sight, or
until its own section has most of the window: what somebody looks at goes first.

`e2e/smooth.spec.ts` checks the rules, and `pnpm --filter site smooth` measures the time.

**The page always moves with the scroll.** There is no place where the wheel turns and the picture stands. A section of one window never stops. A
pinned scene, Motion or Look, goes slowly near each step, so the step can be read, but never quite stands (`SLOW` in
`src/shared/scene/scene.ts`), and its clip has no equal pictures in it. Titles, numbers and pictures come with the scroll, never by a clock, and
early: the title, the text and the controls of a section can be read for at least half a window of scroll. `e2e/smooth.spec.ts` and
`e2e/sections.spec.ts` check both.

**The first press counts.** The key on the desk stands in the page itself, with its place and its pictures. A press before the page's own code is
there is kept, and the machine starts as soon as it can (`keepsPress` in `src/sections/hero/hero.tsx`).

**Changes**: a new picture of the look comes softly over the old one, and only once it is unpacked (`changing` in
`src/sections/look/change.ts`). Light and dark change at once, in one picture, when all of the next look in sight is ready
(`src/shared/look/theme.ts`): a fade would draw the whole page anew twenty times. Another language shows once its fonts and the pictures in sight are there, for 0.9 seconds at most
(`src/shared/language/remember.ts`).

## The two languages

English is at `/`, `/library/` and `/docs/`, and Chinese at the same addresses under `/zh/`. No page or part exists twice.

**A text** is a pair, `{ en: "Download", zh: "下载" }`, in the `words.ts` beside what shows it. One that lacks a language
fails the type check. `inLanguage(language, WORDS)` takes one language out of a tree of them while the site is built, so a
browser gets only the language of its page. What changes stands in blanks: `filled("{many} found", { many: 3 })`, and
`drawn` puts a link into one. Words that moving code writes later are in `LATER`, and the page hands them to it
(`src/page/later-words.ts`). Chinese uses the fixed words of `docs/chinese-words.md` and the words of the app. In a title
`\u200B` marks where a line may end.

**Which language somebody gets** is in `src/shared/language/choice.ts`, the first script of every page:

- On `/`, somebody who never chose gets the first language of their system that the site speaks. Every kind of
  Chinese counts as Chinese. They go to `/zh/` before anything shows or loads.
- Everywhere else the address decides. Somebody whose system speaks another language of the site sees one line that
  offers it, until they close it.
- The icon in the top bar opens a small menu with every language by its own name. A phone has the same list in its menu.
  They are plain links. A click also keeps the choice in the browser's storage, never in a
  cookie, and opens the other page at the same place. From then on nobody is moved.
- Somebody who comes from another page of the site is never moved, so a browser that keeps nothing can't loop.

**One more language** needs a name in `LANGUAGES` and `ABOUT` (`src/shared/language/language.ts`), its texts (the type
check lists each that lacks it), and its addresses in `src/app/`. The menu, the quiet line, the first script, the tests and
what search engines read take the languages from there.

**How Chinese looks**: it uses the font of the visitor's own system, so none is sent. `:lang(zh)` in
`src/shared/styles/tokens.css` takes the tightening out of the letters, gives titles more air and makes them a little smaller.

**The fonts of its titles**: only the titles (`h1`, `h2`, `.section-title` and the names of the four looks) have a font of
their own: Unbounded for Latin letters and numbers, and Noto Sans SC for Chinese (`src/page/fonts/titles.css`). Both files have
only the signs that the titles use, 16 KB together, and only Chinese pages load them. When a title gets a new sign, the build
fails and names it. Then run:

```sh
pnpm --filter site fonts
pnpm --filter site build
```

The first reads the titles from the finished pages in `out/`, and makes the files anew with
`packages/design/scripts/cut-font.py`. It makes the logo's font the same way. It needs uv and the internet.

## The media

Films, large pictures and 3D files are too big for Git (345 MB). They lie in `apps/site/public/media/`, in
one folder for each part of the page, and `apps/site/media.json` lists them with their size and SHA-256.
Small pictures that the first view needs are in Git, in `public/images/`.

| Command | What it does |
|---|---|
| `pnpm --filter site media check` | Is every file there, and is it the right one? |
| `pnpm --filter site media copy` | Copies what is missing from the folder named in `KINEMATE_SITE_MEDIA` |
| `pnpm --filter site media list` | Writes `media.json` anew from what is in `public/media/` |

The site builds without them too. The build then says which are missing, and their places stay empty.
A browser test that plays a film or looks at a large picture skips itself then, so GitHub doesn't run it: run the tests here before a change
to what moves goes in.
To change a picture, put the new file in `public/media/` and run `media list`. Give it a new name if the
old one is already online, because browsers keep a file for long.

The media can lie at another address: build with `NEXT_PUBLIC_SITE_MEDIA=https://media.example.com`. That
address must allow the site to read its files (CORS), because the page draws some of them by itself.

## What goes online

Everything in `apps/site/out/` after a build with all the media. `404.html` is the page for an address
that leads nowhere. Files in `_next/static/` have a new name after each change, so a browser may keep
them for a year. Pages (`.html`) must be asked for anew each time.
