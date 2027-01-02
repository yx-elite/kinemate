# Kinemate

Kinemate turns a STEP file into an animated 3D machine model.
An AI agent proposes what moves, and an engineer checks it.

## Repository layout

`apps/` holds programs that run on their own, in any language. `packages/` holds
libraries that apps import.

- `apps/web/`: Next.js app (screens and local helper). `share-player/` in it is the page inside a shared
  file, built with esbuild into one script and one style sheet. See `docs/share.md`
- `apps/site/`: the website kinemate3d.com (`@kinemate/site`), Next.js built into plain files. Its films and large
  pictures are not in Git. See `docs/site.md`
- `apps/worker/`: Python geometry worker (`kinemate-worker`), started by the web app
- `apps/desktop/`: the desktop app for macOS and Windows (`@kinemate/desktop`), with Electron: a
  window around the web app, with its own Python. See `docs/desktop.md`
- `apps/toolbox/`: Python MCP tool box (`kinemate-toolbox`), started by the AI program for one
  AI run. Its tools let Kinora look at a machine through its part list, ask you and change the
  motion. See `docs/ai-runs.md`
- `apps/maker/`: Python side of Design (`kinemate-maker`): makes the shapes of a machine, checks it and draws
  its parts. `apps/dwg/`, a small Rust program, writes those drawings as DWG, and is optional. See `docs/design.md`
- `packages/make/`: Design (`@kinemate/make`): Kinora makes a machine from words, as a plan of data that programs
  work out and check. A trial, **off** unless `KINEMATE_MAKE=1`: with it off nothing of it may show, load or start.
  Screens may use its sums, never `@kinemate/make/session` or `/change`. See `docs/design.md`
- `packages/design/`: design system (`@kinemate/design`) with brand tokens, the logo and
  its motion
- `packages/test-machines/`: Python generator for test machines
  (`kinemate-test-machines`). Builds STEP files and their truth files from code, for
  public tests
- `packages/schema/`: the shape of every file Kinemate saves and of every answer the helper
  sends to the screens, plus the rule for names (`@kinemate/schema`), checked with Zod
- `packages/workspace/`: everything that reads or writes Kinemate files on disk
  (`@kinemate/workspace`): safe writes, checked reads, the settings store, and
  `KinemateError`. See `docs/workspace-files.md`
- `packages/ai/`: the ways to the AI (`@kinemate/ai`): finds the AI program you picked (Claude
  Code, Codex, Antigravity, Gemini CLI or OpenCode), runs the setup checks and Kinora's runs, and
  keeps API keys in the keychain. See `docs/ai-provider.md` and `docs/ai-runs.md`
- `packages/programs/`: starting other programs (`@kinemate/programs`): `runProgram`,
  `startProgram` (output line by line) and `stopProgram` (ends a program and all its children)
- `packages/geometry/`: geometry jobs (`@kinemate/geometry`): finds the worker, runs one job
  in a job folder and saves its result in the workspace cache. `matchParts` says which part of an older
  revision is which part of a newer one, and `keepWork` carries the motion, the look and the tours
  over. See `docs/geometry.md`
- `packages/viewer/`: the 3D view in the browser (`@kinemate/viewer`), with three.js.
  `<ModelPreview>` shows the machine, picks, hides and cuts parts, and plays its motion and the
  showcase tour, also through the tour's camera. `<ComparePreview>` shows two revisions of it in one
  view. It draws in four visual styles: shaded, outline and realistic (`src/styles`), and ray traced, a
  still on the Look page and a video in Share (`@kinemate/viewer/rays`, which loads only when used). It never
  touches the disk. Its scene is the workspace's frame: Z up, metres. See
  `docs/viewer.md`, also for how fast it is and how to measure that again (`pnpm e2e:local`)
- `packages/share/`: writes a machine as one offline HTML file (`@kinemate/share`): what goes out,
  what stays, and short codes in place of part names. See `docs/share.md`
- `packages/library/`: the sample machines you can download (`@kinemate/library`): the list of them on the internet,
  their downloads and pictures, a workspace made from one, and the recorded run of Kinora's that comes with one. See `docs/samples.md`
- `packages/speech/`: voice input (`@kinemate/speech`): the speech models you can download, their
  folder, downloads, writing down what you said with the model on this computer
  (`transcribe-cpp`) or a cloud service, and the speech stand-in for tests
  (`KINEMATE_SPEECH_FAKE`). See `docs/voice.md`
- `packages/words/`: every text on screen (`@kinemate/words`), in each language Kinemate speaks: `t()` shows a
  text by its key, and `numberText` and `dateText` write numbers and dates the reader's way. See
  `docs/languages.md`
- `private/`: local-only notes and test files. Gitignored. Never commit it, and never
  copy its contents into tracked files.

## Package manager

pnpm only. The version is pinned in the root `package.json`. Never use npm or yarn, and
never create `package-lock.json` or `yarn.lock`.

Run commands from the repo root:

- `pnpm install`: install everything
- `pnpm dev`: start the web app
- `pnpm lint`: lint every package, then run the copy checker (`jscpd`, set in
  `.jscpd.json`). It fails when the same block of code appears twice. Move shared code
  into one function instead.
- `pnpm build`: build every package but the website, which has checks of its own (`pnpm --filter site build`)
- `pnpm test`: unit tests (Vitest). Test files sit next to their code as `*.test.ts`
  inside a `src/` folder, and in `apps/desktop`, which has none.
- `pnpm test:changed`: only the unit tests your changes reach, against `origin/main`
  (Vitest follows the imports). Changes you have not committed count too.
- `pnpm test:race`: the lock stress test. Separate programs race for one module's lock on a
  real disk. Set `KINEMATE_RACE_FOLDER` to race on another folder, such as a network share.
- `pnpm e2e`: browser tests (Playwright, in `apps/web/e2e`). Locally it builds the app
  first. Run `pnpm --filter web exec playwright install chromium` once before the first run.
- `pnpm e2e:changed`: only the browser tests your changes can touch. It turns the files changed
  against `origin/main` into areas, prints them and why, and runs the tests of those areas and
  every test file you changed. Never the `@local` ones. `--area chat,settings` picks areas by
  hand. See `docs/manual-testing.md`.
- On your computer, run the changed tests while you build. CI runs the full suite on every pull
  request. Never merge on red.
- Every browser test needs an area tag, such as `{ tag: ["@motion", "@chat"] }`. The areas, and
  the map from folders to areas, live in `apps/web/e2e/areas.mts`. `pnpm lint` fails on a test
  with no area. Add a new folder that only some pages use to the map.
- `pnpm two-people`: runs the last build twice, as two people on two pretend computers,
  for testing teamwork by hand. See `docs/manual-testing.md`.
- `pnpm e2e:local`: browser tests tagged `@local`, which need things only your Mac has,
  such as a real STEP file or a signed-in Claude Code. CI never runs them.
- `pnpm e2e:slow`: the same browser tests on a pretend slow computer. Busy loops take the
  processor away, so the tests run about as fast as on the CI machines. A helper, not a
  check: use it when a test runs out of time on CI, or after a change to the 3D view. It fails
  when a test takes more than half of its own time limit. See `docs/manual-testing.md`.
- `pnpm --filter web add <package>`: add a dependency to the web app

## Python

uv only. Never use pip, venv or requirements.txt directly. The root `pyproject.toml` is a
uv workspace with `apps/worker`, `apps/toolbox`, `apps/maker` and `packages/test-machines` as members.
They share one `uv.lock` and one `.venv`. Python is pinned to 3.12 in `.python-version`,
because cadquery-ocp-novtk needs it. Each member uses the src layout:
`<folder>/src/kinemate_<name>/`.

Run commands from the repo root:

- `uv sync`: install everything
- `uv run kinemate-worker` / `uv run kinemate-toolbox`: run a program
- `uv add --package kinemate-worker <package>`: add a dependency to one member
- `uv run python -m kinemate_toolbox <run folder>`: start the tool box by hand, as the AI
  program starts it for a run. The run folder holds `request.json`. See `docs/ai-runs.md`.
- `uv run ruff check`, `uv run ruff format` and `uv run pytest`: lint, format and test.
  Settings live once in the root `pyproject.toml`.
- `uv run python -m kinemate_worker <job folder>`: run one worker job by hand. The job folder
  holds `request.json`. See `docs/worker.md`.
- The web app finds the worker's Python in `.venv` by walking up from its own folder.
  `KINEMATE_WORKER` points it at another program instead; the browser tests use a stand-in
  worker this way (`packages/geometry/test/stand-in-worker`).
- Worker messages and cache files have one shape, in `packages/schema` (Zod). Python checks
  against JSON Schema copies in `packages/schema/json/`. After changing a shape, run
  `pnpm --filter @kinemate/schema json`; a test fails when the copies are out of date.
- The shape of a saved file never changes while its `format` stays: a teammate may read it with an older Kinemate.
  `packages/schema/shapes/` keeps a copy of each, and a test fails when one changed. See "Raise a format" in
  `docs/workspace-files.md`.
- After moving a member folder, delete `uv.lock` and run `uv sync`. An old lock file
  keeps the old paths, and `uv lock` fails on it.

## Automatic checks

`.github/workflows/ci.yml` runs on every push to `main` and every pull request, on
macOS and Windows, with one job on Linux. Every job starts with `.github/actions/setup`: `pnpm install --frozen-lockfile`
and `uv sync --locked` (the AI run tests start the Python tool box). Then, at the same time:

- **Check**, one job per system, also on Linux: `pnpm lint`, `pnpm build`, `pnpm test`, `pnpm test:race`,
  `ruff check`, `ruff format --check`, `pytest`, then both Python apps. On Windows it also runs the
  lock race on a network share.
- **Browser tests** (`.github/actions/browser-tests`), four parts on Windows: `pnpm e2e --fully-parallel
  --shard=1/4` and so on, each part on its own computer. Part 3 also runs the `@share` tests on a
  network share. macOS runs them all in its Check job, after the checks: GitHub often has too few free
  Macs, so a run asks for one Mac only.

GitHub cancels a job that waits 15 minutes for a free computer, most often a Mac. It is not a failed
test: the job has no steps. `.github/workflows/rerun.yml` re-runs those jobs by itself, up to 20
times, when no other job failed.

A test must never need another test to have run before it: that one may run in another part.
Run the same commands locally before pushing.

When a browser test fails only on CI, look before changing code. The run keeps a recording
of every failed test, and of tests that passed on the second try, for 7 days:
`gh run download <run id> --dir <folder>`, then
`pnpm --filter web exec playwright show-trace <folder>/<recordings>/<test>/trace.zip`, where
`<recordings>` names the system and the part. It shows what the page drew at each step. Never push
a fix for a cause you have not seen.

Every browser test run also watches the time (`apps/web/e2e/time-budget.ts`). A test that passes
but takes more than half of its own time limit gets a warning on the run's page, and so does a test
that passed only on its second try. Above 80% the run fails. Fix a warning while it is small: make
the test wait for less, or give a test that waits on real work a longer limit with
`test.setTimeout`.

Before you fix a browser test that is slow or runs out of time on CI, read `docs/slow-tests.md`.
It lists what was tried before and what failed. Add a row for every try of your own, also a
failed one.

- Versions come from files: Node from `.node-version`, pnpm from `packageManager` in
  `package.json`, Python from `.python-version`.
- Commit lock file changes together with the `package.json` or `pyproject.toml` change.
  The checks fail on an out-of-date lock file.
- Actions use major tags (`@v7`). `astral-sh/setup-uv` publishes no major tags, so it uses
  an exact version.
- Dependabot (`.github/dependabot.yml`) opens monthly pull requests for actions, npm and
  uv packages. Merge them when the checks pass.

## Test machines

Customer STEP files never go in this repository, so public tests use machines built from
code. `uv run kinemate-make-test-machine conveyor` writes `test-conveyor.step` and
`test-conveyor.truth.json` to `.cache/test-machines/`. Never commit generated files: tests
build them on demand. The truth file is the answer key for what moves, which way and how
far. Check results against it instead of hard-coding numbers. `uv run kinemate-score` scores
an AI proposal against it, and a real run on your own Claude Code prints that score (see "Real
runs and the score" in `docs/ai-runs.md`; it costs money, and CI never runs it).
`uv run kinemate-make-test-machine cell` builds a second machine that is not a conveyor: a small
pick-and-place cell, drawn with Z up, with an outfeed lift that carries a short belt. The score
picks its checks from the truth file's `kind`. `uv run kinemate-make-test-machine cell-rev02` builds the
same cell after a designer's changes, with a truth file of what became of each part, for tests of
`matchParts`. `uv run kinemate-make-test-machine linkage` builds three
small linkages for pins, each its own module: a swing cylinder (also drawn as a customer would, with a
built-in mount or an in-house bracket and drawing numbers for names), a crank slider and a four-bar. Their
truth files say what moves and where each pin is; the score can't score them yet.

## Conventions

- TypeScript everywhere. Next.js App Router lives in `apps/web/src/app`.
- The `@/` import alias works only inside `apps/web`. Shared packages are imported by name.
- Next.js is version 16. Read `apps/web/AGENTS.md` before writing Next.js code.
- Code must run on macOS and Windows. Use `path.join`, and avoid shell-specific scripts.
- The chat agent is **Kinora** on screen: use `AGENT` from `apps/web/src/lib/agent.ts`, never the
  name written out. Name the engine only where it matters: the AI settings, sign-in, and "Runs on
  Claude". Kinora runs on the AI the person picks in Settings › AI (Claude Code, Codex, Antigravity,
  Gemini CLI or OpenCode), so never write an engine's name out either: take it from `ENGINES` in the
  same file, and a program's name and words from `PROVIDERS` in
  `apps/web/src/components/provider/providers.ts`.
- A text on screen goes in `packages/words/src/en/`, never straight into a screen: `t("settings.title")`. Its key
  says where it stands, not what it says. One whole sentence each, with blanks (`{{why}}`) for what changes and
  two forms for a count (`parts_one`, `parts_other`). Call `t()` inside a component or a function; a list with
  texts is a function too (`const themes = () => [...]`). Lint fails on a text written into a
  screen. `englishFiles` in `apps/web/eslint.config.mjs` is for words no person reads: never add a screen there.
  An error, or any sentence Kinora or a log reads too, is `say("errors.moduleExists", { name })`: `told` writes it in
  the person's language and `inEnglish` for the other. See `docs/languages.md`.
- A new or changed English text gets its Chinese in the same change, with the fixed words of `docs/chinese-words.md`:
  a test in `packages/words` fails until it is there.
- Screens never import `@kinemate/ai`, `@kinemate/geometry`, `@kinemate/library`, `@kinemate/programs` or `@kinemate/speech`. Only the
  helper (route handlers and `src/server`) uses them, because they start programs, read the keychain and load
  native code.
- `@anthropic-ai/claude-agent-sdk` and its peers are pinned exactly. Kinemate always runs the
  person's own Claude Code, so `pnpm-workspace.yaml` blocks the copies the SDK would install.
  After updating the SDK, record the real test question again (see `docs/ai-provider.md`), and
  the real run (see `docs/ai-runs.md`).
- The app listens on `127.0.0.1` only. `src/proxy.ts` refuses every page and file asked for at
  any address but `127.0.0.1` or `localhost`. Helper routes use `defineRoute`, which refuses
  the same way, and also refuses changes sent from other websites. Every helper route must use
  it: the proxy leaves `/api/` out, because Next.js cuts the body of a request a proxy sees at
  10 MB, which would cut a STEP upload short. Screens call them through `api` in `src/lib/api.ts`. To open the app through
  another name you trust, such as a tunnel to your phone, list it in
  `KINEMATE_ALLOWED_HOSTS` in `apps/web/.env.local` (names split by commas). No other website may
  show the app in a frame (`headers` in `apps/web/next.config.ts`); only the app itself does, in the Share window.
- Licence: Apache 2.0.

## UI

- shadcn/ui on Base UI (`style: base-nova`), Lucide icons, and
  Motion (`motion/react`) for animation.
- Animated icons come from lucide-animated: run
  `pnpm dlx shadcn@latest add "https://lucide-animated.com/r/<name>.json"` inside `apps/web`,
  then move the file from `components/ui` to `components/icons` and change its `cn` import
  to `"cn"`. Play them from the whole row with `useIconHover` in
  `components/animated-icon.tsx`. A Lucide icon with no animated version goes through
  `still()` in `components/still-icon.tsx`, and so does the grid icon, which never moves. Sparkles mean Kinora or
  the AI, never motion: the Motion page has the route icon.
- Add shadcn components only when a screen needs them:
  `pnpm dlx shadcn@latest add <name>`, run inside `apps/web`. Never add them all.
- The main font goes in the `--font-sans` slot (Geist, set in `layout.tsx`). Components
  use the slot, not a font name.
- The code font (Geist Mono, `font-mono`) is for real code only: `<code>` and `<pre>`, such as a
  terminal command to copy, a file path, a code block in the chat or error details. A field that
  holds a path or a key takes it from `CODE_FIELD` or `CODE_FONT` in `components/code-field.ts`.
  Everything else is in the main font: numbers, counts, version names, axis letters, tags and keys.
  Numbers that change get `tabular-nums`, so they don't jump. A lint rule fails on `font-mono`
  anywhere but on `<code>` and `<pre>`.
- Every shortcut is in `apps/web/src/lib/shortcuts.ts` (`SHORTCUTS`): its words, its keys written
  once for both systems ("mod+shift+z"; `windows` only where they differ), and its area. Never write
  a key into a screen. `useShortcut(id, run)` hears one. `<Keys id>` in `components/keys.tsx` shows
  its keys, and so do a tooltip (`Tool`'s and `SideTip`'s `shortcut`) and a menu row (`shortcut` on
  an `ActionItem` or a part menu's entry). The shortcuts panel (`ShortcutsPanel`, "?" on any page,
  your menu and Search) lists them all by itself, the groups of the page you are on first. A new
  shortcut must be a standard one that other common programs use, and must not take a key a browser
  keeps (⌘W, ⌘T, ⌘N).
- The display font is Unbounded, in the `--font-display` slot (set in `layout.tsx`). It is the logo's
  font. Only the logo, `/brand` and the name Kinemate where it stands as a title (`<BrandName>`, such as
  in the open sidebar and on the welcome page's picture) use it. Every other title is in the main font,
  weight 600, through `--font-heading`.
- Brand colours come from the `@kinemate/design` tokens, such as `bg-lime` or
  `var(--km-carbon)`. Never write a brand colour as a hex literal: a lint rule fails on
  hex colours in `apps/web/src`. `/brand` shows the logo, colours and motion kit.
- Screen code never touches the disk. A lint rule stops `apps/web/src` from importing
  `node:fs`. Disk work goes through `@kinemate/workspace`.
- A setting you switch, such as the theme or the Display card's switches, is saved in
  settings.json on this computer, never only in the page's memory. It must still be there
  after a reload, a restart or another port. Add it to `AppSettings` and `SettingsChange`
  (no default there), and read it through `SavedChoices`. Only how the page is laid out,
  such as a panel's width or a fold, stays in the browser (`useKept`).
- Words beside a setting are short: one line, about ten words at most, such as "Frosted
  cards over the 3D view. Off is faster." Say what it does, not how it works.
- Every text in the app is professional: short, clear, and in the words engineers know from CAD and other desktop
  programs. This is for screens only; docs and comments stay in simple English.
  - A button is a verb and its object, as other programs write it: "Add motion", not "Make a move by hand".
    Two words where they are enough, three at most. No chatty phrases, and never "I" or "my".
  - A description is one line, about ten words at most. Leave it out when the title or the button says it already. Two
    sentences only when the second is a warning. Never cut what happens to someone's work, what leaves this computer
    or what costs money.
  - One word for one thing, everywhere: a button, the card it opens and the menu row use the same one. Look for the
    word in `packages/words/src/en/` before you pick a new one.
  - Plain, not stiff: "Use", not "Utilise". Say what happens, and in an error what to do next.
  - The Chinese follows the same rule, with the words of `docs/chinese-words.md`.
- Every colour comes from `@kinemate/design`. `uiColors` in `src/tokens.ts` holds the
  surface and text colours for light and dark, and `theme.css` is generated from it.
  `globals.css` only points shadcn's names (such as `--border`) at `--km-*` tokens. A test
  fails if it contains a colour value.
- Themes: `data-theme` on `<html>` is `light`, `dark` or `system`. Use the `dark:` variant
  or the tokens. Never add a `.dark` class.
- Look and feel:
  - Cool greys only (a touch more blue than red). Never mix in warm greys.
  - One accent. Lime is the only bright colour. No blue or purple. Status uses `ok`,
    `busy` and `bad`, only on small dots, short text and the plan limit meters. `ok` is a plain
    green in both themes, never lime: lime means "live", not "fine". The one exception is the
    `destructive` button. The view cube's X, Y and Z axes are red, green and blue, as in every
    CAD program (`viewCube` in `@kinemate/design`). The other place blue is used is the motion
    arrows on the Motion page: see-through blue chevrons that flow along each belt and an arrow along
    each long slide or turn while it moves, with a soft glow, as in the product prototype (`stageArrow`).
    They are drawn from the motion, never by hand, and never pass for the selection's lime. On the compare
    page the parts that changed are amber, green or red on a plain clay machine (`stageCompare`), the same as the dots
    in its list: pale, and in full only the one you chose. The rows of the motion timeline have a colour each,
    soft tints of six hues (`--km-row-*`), so you can tell one row's steps from its neighbour's. They say which
    row, never good or bad: its icons are in the text colour. The one other place they show is the small dot of a tab group in the desktop app. The
    Custom background tile shows a colour wheel with every hue, because it picks any colour.
  - The AI providers' logos keep their own brand colours, in light and dark, ready or not
    (`ProviderMark` in `components/provider-mark.tsx`, colours in `providerColours`). It is the one
    place other brands' colours show. Lime stays the only bright colour of Kinemate's own screens. A
    logo with no colours (Codex, OpenCode) is in the full text colour, never grey. Only the
    sidebar keeps its icons colourless: its AI row shows the mark in one colour (`mono`).
  - The pages outside the 3D workspace are calm, and the machines are the only thing in colour on them:
    - The Workspace page (the first page, called Home in the code) shows the workspaces as folders, and nothing else: no modules, no details. A workspace shows its modules as
      tiles or as a list, with one switch that is remembered. They stand in groups (`groupsOf`): Pinned, Recent (opened in the last week) and
      Other modules. The order is the same everywhere (`usualOrder`): the pinned ones, then the one you opened last.
    - A machine is a picture until you point at its tile. Then it turns slowly all the way round, live, and goes back to its front
      when you leave (`MachinePicture`). On the Overview and in the details it goes round all the time. It never follows the
      pointer and never swings back and forth. Only one tile is live at a time.
    - The name of a workspace or a module has at most 40 characters (`NAME_MAX`), so it fits on its folder, tile and tab.
    - One click always opens. The details of a module come from the small "i" on its tile, beside the list, and Escape
      puts them away. A button that can't work yet, such as Motion of a module with no motion, is off and says why.
    - There is one sidebar (`Sidebar` in `components/app-shell/sidebar.tsx`), never two side by side. Shut, it is a slim
      row of icons: Search, Workspace, the Library, the workspace you are in, the AI and you. Open, the same icons stay where they are and
      get their names, and the page's own list stands under them (`panel` of `Frame`, the part called "side panel"). It is
      shut on a new computer, and stays as you leave it. The page makes room for it: fewer folders to a row, never less
      room between them.
    - The page's list is plain: a small icon and a name to a row, never a picture of a machine.
    - The Library (`LibraryBoard` in `components/library/`) has machines to download and open, as tiles in sections. A section's
      name shows only when there is more than one. A tile has the picture, the name, one line, the size and one button; the rest is in
      the dialog a click opens. Its pictures are all made by one rule, so the machines look equally big
      (`packages/library/pictures/`). Its icon is Lucide's `PlayingCardsFan`, everywhere. The sidebar's moves (`components/icons/playing-cards-fan.tsx`, drawn by us).
    - A machine stands in its own small `studio`, plain and neutral, everywhere but on its Overview, where a background
      its builder chose shows too.
  - The look is set once, as recipes (Tailwind `@utility`) in `globals.css`. Screens use
    the recipe names, never one-off corner, ring, shadow or blur classes. A lint rule fails
    on `rounded-*` (except `rounded-full` for dots), `shadow-*`, `ring-*`, `border-dashed`
    and `backdrop-*` in `apps/web/src`. Only the `/brand` page is left out.
  - Profile faces are round too, like dots: `PersonAvatar` in
    `components/person-avatar.tsx`, on shadcn's Avatar. The default picture is drawn on
    this computer from the user name, by the helper (`/api/avatar`), so the drawing code never
    loads in a page, and nothing comes from the internet. It uses the pastel people palette, `avatarPastels` in `@kinemate/design`. Lime is never used in it.
  - Edges: in light mode a hairline ring and a short contact shadow, like paper on a desk.
    In dark mode a faint light ring and a light top edge, because shadows don't show on
    dark. Both live in the `--edge` and `--shadow-*` variables, set once per theme. Thin
    `border` lines still split rows inside a card.
  - Recipes and where they go:
    - `btn`: every solid button, in the 3D look of `apps/web/src/app/buttons.css`. Only `<Button>` writes
      its classes. `btn-primary` is the main action, `<Button>`, one per area: the main colour (`--km-primary`).
      Carbon in light mode, with a light at its top. White in dark mode, where light can't be seen, so its
      depth is drawn with shade: a grey foot, a grey edge and a dark shadow. `btn-secondary` is every other
      solid button, `<Button variant="raised">`: white in light mode, charcoal in dark. Hover, pressed and
      shadow colours are worked out from the accent, so never write one: white and red get darker under
      the pointer, and carbon lighter. A size changes only the height,
      padding and font size. `<Button>` puts bare words in a `<span>`; a link that wears `buttonVariants`
      does it itself. Give an icon in it no size or colour: it is 14 px in the label's colour.
    - `<Button variant="destructive">`: the button that confirms a delete, in the dialog that asks first
      (`<FormFooter destructive>`). `btn-primary` with the accent set to `bad`. The
      step before it, such as a trash icon on a row, is a quiet grey icon button whose icon
      turns red only while you point at it or its dialog is open. Every delete and clear asks
      first this way, never at once: `<DeleteButton>` in `components/delete-button.tsx` (a
      trash icon, or words in a settings row), or a `danger` item in a "..." menu that opens
      `<DeleteForm>`.
    - `item`: things with no fill until you point at them: the rows of the sidebar and of
      folders, menu items, segments and quiet icon buttons (`<Button variant="quiet">`).
      The current or chosen one (`aria-current`, `aria-pressed`, `data-checked`) rises to
      the raised look: the 3D look of `btn-secondary`, with light from the top, a crisp ring and a short
      shadow, from the `--chosen-*` colours in `buttons.css`. In dark mode it is a step brighter than that
      button, and one more on the stage's glass, so it always stands up from what it is on.
    - `link`: a text button with no fill, such as "Factory settings ›" and "‹ Scene"
      (`<Button variant="link">`). Only its words darken while you point at it.
    - `pick`: a picture you choose, such as a background tile (`<Tiles>`). It fills while
      you point at it like `item`, but the chosen one is not raised: a 2 px ring in the main
      colour stands round its picture, 2 px away, with a check in the main colour.
      Square pictures are places (backgrounds); round ones are light (`<Tiles round>`).
    - `tiny-page` and `tiny-frame` (`panels.css`): a small picture of a module's page, for the choice of the panels' places
      (`LayoutPicture`), and the edge round it. Only quiet greys, the toy machine and the timeline too, so the panels stand
      out. At full size its lines stand on whole pixels.
    - `field`: inputs.
    - `track`: a sunken holder, such as the thin read-only banner. `choices` is the same for a
      `<Segmented>` choice: its hairline stands outside, so a tab group, a field and a button side by
      side have one height and one edge. Its corner is 10 px and its parts' 7 px, so they stay parallel.
    - `veil`: a short note that floats on a 3D stage, such as "Look preview" or the "Click a
      face" hint. A see-through tint with no blur, so the machine stays in sight, and the words
      in the full text colour, never muted. Only one line of words and a button: menus and
      cards on the stage use `menu`, which is frosted there.
    - `card`: a plain card with no title band, such as an alert card.
    - `tray` and `sheet`: a titled section, such as a settings group (`<SectionCard>`) or a
      workspace's modules as a list. The tray is the outer frame, 5 px around the sheet
      (`--tray-inset`). The sheet is the raised surface inside it, its corner 5 px tighter so
      the two corners stay parallel.
    - `pane`: a flat framed box inside a sheet, such as a file path.
    - `slot`: an empty place waiting for something, drawn with a dashed edge. `slot-sm` is the
      same at a control's size, with its 8 px corner, such as an empty side on the factory's plan.
    - `float`: toasts, the phone drawers and the job card on a 3D stage. Solid, with a long
      soft shadow.
    - `float-tray`: dialogs. The `tray` frame with the `float` shadow, holding a `sheet`: the title at the left, an X, and
      Cancel with the main button at the foot. Always solid, never frosted: a dialog asks you to stop and answer.
    - `dialog-split` with `dialog-side` (`apps/web/src/app/dialogs.css`): a dialog with a side (`SplitSheet` in
      `components/app-dialog.tsx`). At the left something to look at or to pick from: the new workspace's folder, a place for a
      file (`dialog-drop`), the places of this computer or the picture in the Share window. At the right the title and what you
      fill in. The foot says where it goes (`FootNote`), beside the buttons, but New workspace says it under the name. The side sits 5 px inside the sheet, as the sheet does
      in its tray, so the three corners are 16, 11 and 6 px. `size` of `AppDialog` sets the width, so a dialog is never flat, about twice as
      wide as high at most: `form`, 460 px, with a side or several fields, `path`, 495 px, for New workspace, which shows a whole path
      beside its side, `list`, 640 px, with a list, and `quick`, 380 px, for a question or one field (rename, note, delete, restore), which has no side. `film-frame` is the video in the Share window, a print in its side.
    - `welcome` and its parts (`apps/web/src/app/welcome.css`): the first start. One panel in the middle of the
      window, 1120 × 700 px, half a film of a machine that runs and half the steps, and nothing in a box: one question
      to a step, in the middle, with much air round it. The film stands on its own ground (`--km-film-lit` and
      `--km-film-far`). In a window under 1180 px the panel is the window itself, and under 960 px the film is a band
      over the steps. Its corners, its name field and its button are rounder and bigger than the app's, here only.
    - `menu`: menus and popovers, such as "..." and the AI menu. The `float` look with a
      tighter corner and compact 28 px rows. Bars and cards that float on a 3D stage use it
      too: their 36 px rows keep the 12 px corner from turning into a pill. Every `menu` is
      frosted, so all menus look alike: over a page a little (`--fill-frost-page`, 80% in light
      mode and 85% in dark, with a blur), and while a 3D stage shows more (`--fill-frost`, 50% and
      75%), so the machine glows through. The stage marks itself (`data-stage` on `<html>`) and
      turns the stronger frost on (`data-frost`) only for a quick 3D view: on the plain picture,
      or once the view lowered its quality because it was slow, its menus are solid. It is solid when the computer asks for less see-through, and when you
      turn **Transparency** off (Settings › Appearance, or Display on the stage). That puts
      `data-solid` on `<html>`, which also makes `veil` and `glass` solid. Over a dark background
      on a light page, the stage also puts `data-tone="dark"` on `<html>`: every `menu` is then a
      dark island with the dark theme's colours, so its words, icons and lines show on the dark that
      glows through. `dark:` classes work inside it. A lone control on the stage with no card around
      it, such as the builder's chip, joins with `on-stage`. In a menu with icons every row has one, 14 px,
      so the words of all rows start on one line. The version switch beside the module's
      name (`VersionSwitch` in `components/model/version-switch.tsx`) says what the stage shows (Current,
      a saved version or another STEP file), and its menu leads to the others. A panel's title
      row is `PanelHead` in `components/model/panel.tsx`: 40 px, with the name as its title
      (`CARD_TITLE`). Everything in the card ends 12 px in, also the icon of the title's button, whose own
      box is 6 px from the side. No line stands under a card's title, and none splits its parts: they
      stand apart by space. Only a foot that stays while the card scrolls (`CARD_FOOT`), such as Reset or
      Chat with Kinora, has a line.
      A small card that opens from the stage's bar, such as Views or Check fasteners, is
      `BarCard` in `components/model/bar-card.tsx`. When it has a title it starts with
      `CardTop`: a 44 px row, the title in the main font, and what the card is for behind an
      "i", never as lines of text. Its list rows line up their words with the title.
    - `panel-ground`: the ground of a docked side, its strip of names and a timeline that crosses the whole foot,
      with a hairline to the 3D view (`data-side`). Frosted like a `menu` over a quick 3D view, a little stronger
      because small words stand on it (`--fill-ground`), and solid in the same cases. It also needs `on-stage`.
      A fill mixed from a `--km-*` colour in a variable of its own must be set on the dark island too
      (`:root[data-tone="dark"] .on-stage`), or it keeps the light page's colour under the island's white words.
      The other recipes of the panels are beside it in `apps/web/src/app/panels.css`.
    - `knob`, `bed` and `thumb`: `knob` is the round handle of a slider, a blank `raised` button, white
      in dark mode. A slider with a bed, such as the effort slider, has a 20 px track, `bed`, with the
      same 4 px corner as its handle, `thumb`: a slim `knob`. `switch-knob` is the knob of a switch.
    - `tree-view`, `tree-edge`, `tree-row`, `tree-hit` and `tree-gone` (`apps/web/src/app/details.css`): the parts tree.
      A row is 24 px high with a 6 px corner, 32 px for a finger, and ends with its amount (`tree-amount`), in whose place its
      20 px buttons (`tree-act`) show while you point at it. Its fill starts at the row's own level (`--row-in`), never over the
      lines of the levels above. The buttons under the tree are 22 px (`btn-slim`).
    - `card-fresh`, `card-fields` and `card-row`, in the same file: what is in the details panel. New content fades in
      softly, a field takes the size of the words beside it, and a row you click fills like `item`. `kinora-note` is the quiet
      fill under a question's answers with what Kinora says to it. The panel's cards
      are `DetailsCard` with a `PanelHead` as title, and the icons in them are in the text colour. A text of
      its own, such as a shot's **Description**, has its small name over it, as the facts have. Its box is one line high and
      grows with the words to three, then it scrolls (`DescriptionField` in `components/tour/shot-card.tsx`).
    - `bar` and its parts, in `apps/web/src/app/timeline.css`: a step on the motion timeline, a tint of its row's colour
      with a hairline edge and a 6 px corner (`--radius-bar`), in rows of 24 px under headings of 19 px (`tl-band`). A row's colour is
      its `data-hue`, one of the `--km-row-*` tokens, and everything on the row is worked out from it: never write a second
      one. `bar-fill` fills a running step up to the playhead, `bar-wait` is the dashed line while a row waits,
      `bar-beside` the words of a step too short for them, `bar-follows` a pulley's stretch while its belt runs, and
      `bar-ghost` and `bar-was` a change of Kinora's that waits for you. The chosen step has an edge in the live colour. `tl-link` is
      the line between two steps, 1.25 px, and `tl-light` the small light that runs along it while the cycle plays, as thin as
      the line, with no glow. `tl-whole`, `tl-window` and `tl-end` are the strip over the ruler, and `tag-slim` the time over
      the playhead: a chip in the live colour with a slim 4 px corner. Play and Pause is a quiet button like the ones beside it.
      `tl-mark` is the one mark before a row's name: the icon of its kind while it rests, which turns into the moving dots
      (`tl-wave`) while the cycle plays and the row moves. The place is never empty and no name moves.
    - `cycle-strip` and `cycle-tag`, in `timeline.css` too: the cycles of a module as the last row of the timeline, 28 px (36 px for a
      finger), only with two or more. The open one has a flat quiet fill and never the raised look: the desktop app's own tabs look like that.
    - `sign` (`apps/web/src/app/signs.css`): what Kinora does on a machine, 16 px, through `SignSlot` in
      `components/kinora-sign.tsx`: the moving dots, an amber dot with a soft ring (`PulseDot`), or a green or red dot. In a list its place
      is kept while there is none, so nothing moves. `tab-sign` puts it where a tab's "x" shows, and `sign-corner` (`SignCorner`)
      in the corner of a sidebar icon, which `sign-cut` cuts away round it.
    - `guide-card` and its parts (`apps/web/src/app/guide.css`): the card of the getting-started guide, a grown `tip`, 288 px
      wide: ink on a light page and light on a dark one. It points at the next button, which wears a 2 px ring. The guide finds
      its places by `data-guide` on the page: keep that mark when you change a screen. A place that is a
      whole area, not a button, wears `guide-area`, so its ring is round too. See `docs/samples.md`.
    - `tip`: tooltips, through `<Tip>` in `components/tip.tsx`. A button with only an icon always has one, never the browser's
      `title`: a lint rule fails on it. A name that may be cut off, and a row of a long list, takes `data-says="..."` instead
      (`components/says.tsx`): all of them share one tooltip, so a row costs nothing, and it shows only when it says more than
      the screen does. While a menu is open only its own rows have a tooltip, beside the menu.
    - `keys`: the keys of a shortcut, through `<Keys>`: plain muted signs in the main font, with no box,
      ring or fill, the same in a menu row, a tooltip, a sentence and the shortcuts panel. On a tooltip
      they take the tooltip's own muted words. A Mac's signs (⌘ ⌃ ⌥ ⇧) are drawn as icons, never
      taken from a font, so they are as tall as the letters beside them, in Apple's order ("⇧⌘Z").
      Windows shows words joined by "+" ("Ctrl+Shift+Z"). A range is "⌘1–9".
    - `tick`: the box beside an answer you tick with others, with the slim 3 px corner. A round you
      choose one of is a ring with a dot (`Radio` in `components/motion/answers.tsx`).
    - `meter`: a meter's track and fill, round at both ends. A plan limit's fill says how much is
      left: `ok` while under half is used, `busy` from half, `bad` from 80%. Any other meter is
      in the text colour.
    - `side` and its parts (`apps/web/src/app/sidebar.css`): the sidebar, 52 px shut and 264 px open until you drag it (the width is kept in a cookie, `lib/side-width.ts`). Everything in it is
      laid out for its open width and only shown or hidden (`side-words`, `side-shows`), so nothing moves inside it while
      it opens. Its rows and the raised row all take their width from `--side-row`, which glides with the
      sidebar, so they always end 8 px inside its edge. Never set or measure such a width by code.
      `side-row` is a row, Search too, which has no field of its own, and `side-ground` the
      ground it stands on over a 3D stage, which slides out over the stage, so the 3D view never changes size.
    - `panel-card` and `tile-lg`: the note about a new version at the foot of the open sidebar, and the 36 px tile of its
      icon, as tall as the two lines beside it. The AI under it is one quiet row (`AiRow`): a click opens the AI menu, and
      while the sidebar is open every limit rises from behind it as you point at it.
    - `page-wide`, `shelf` and `shelf-row` (`apps/web/src/app/folders.css`): the column of a page that uses the room it
      has. The Workspace page, a workspace and the pages of a module share it (`WidePage`), so the title stays where it is as you go
      from one to the next. `Shelf` is the same with things side by side: 2 to 5 to a row. Folders stand 40 px
      apart, because they open; the tiles of modules, which have a frame, 20 px.
    - `folder` and its parts, in the same file: a workspace on the Workspace page (`WorkspaceFolder`), with its first machines as
      papers in it and its name on a high, solid cover that leans a little. Point at it and the cover leans further, and the
      papers spring out and float over it. A module with no picture is a plain paper, and a folder with no machine has two
      blank sheets (`folder-sheets`). It is drawn from shapes, by us. Its corners are 14 px and its papers' 10 px, because it
      is an object, not a card. A smaller one sets `--folder-scale`, its width beside a folder on the Workspace page, so its corners shrink
      with it, such as the one in New workspace (`FolderPicture`).
    - `wait-tray` and its parts (`apps/web/src/app/waiting.css`): the messages you write while Kinora works, as a tray that stands
      behind the chat's box and comes out over it (`WaitingTray` in `components/motion/waiting-tray.tsx`). It is 12 px narrower than the
      box on each side and reaches 12 px behind it, where `wait-clip` cuts it off, and the box itself never moves. One gap, 10 px, runs all round what is in it, and every corner is worked
      out from the tray's own, 14 px, by how far inside it stands: a row (`wait-row`, `wait-lifted` in your hand), then its grip and its
      buttons (`wait-grip`, `wait-item`). Its one button is quiet words, never a raised button. Your words fly from the box to
      their row, and from there into the chat (`message-flight.ts`). A flight over the page is `fly` in `components/motion/fly.ts`, here and for a number that
      drops into the box: never write a second one.
    - `studio`, `machine-still`, `push-pin`, `module-tile`, `mini-cycle`, `cycle-bar` and `live-note`, in `apps/web/src/app/machines.css`:
      the light a machine stands in, its picture (drawn once on this computer, `machine-shots.tsx`), the push pin in the corner of a pinned tile,
      its tile (a `tray` with the studio raised in it, its name at the foot, and when it changed, in whose place its buttons show while
      you point at it), its cycle as a small timeline, how long a cycle is beside the others, and the frosted card that floats
      on a machine's stage, such as the facts on the Overview. A module with no motion keeps that card, with a blank cycle.
    - `dark-island`: something of the page that stands on a dark background while the page is light, such as that card.
      It wears the dark theme's colours, as a `menu` does over a dark stage.
    - `mark` and `mark-bar`: the marks of a chart, such as the squares of the Usage heatmap and the
      bars beside it. One series only, in the text colour at a strength that says how much: cool grey,
      never lime.
    - `scrollbar`: the bar of a `<ScrollArea>` (`components/ui/scroll-area.tsx`). Every box that
      scrolls uses it, never `overflow-auto`, so every bar looks the same: a 3 px line, 4 px in from
      the edge, that takes no room. Hidden at rest, shown while you scroll or point inside, a little
      darker while you point at it. Only its thumb takes the pointer, so an edge you drag to resize
      still works beside it. The motion timeline has none: the strip over its ruler moves it sideways.
    - `window-drag`, `window-hold`, `window-row`, `tab`, `tab-group` and `tab-ground`
      (`apps/web/src/app/desktop.css`): the desktop app's top row (`DesktopRow` in `components/desktop/`), 40 px,
      only where the app's bridge is (`desktop:` variant, `data-desktop` on `<html>`). It holds one tab for each
      open module, with the icon of the page it shows and its name, and no tab for Workspace: the sidebar leads there.
      The raised look slides from tab to tab (`useThumb`), and the "x" (`tab-x`) shows while you point at a tab. A
      group is its name (`tab-group`) and its tabs on one sunken ground (`tab-ground`), which is measured, not drawn
      round them. The row's empty part moves the window (`window-drag`), so everything you click in it
      is `window-hold`. The system draws the window's buttons over the row, on Windows too, so never draw one. There
      the row ends where they start (`window-row`), and nothing else goes in the window's top right corner. See
      "The top row and its tabs" in `docs/desktop.md`.
    - `glass`: the sticky top bar only. Over a still or dimmed page, glass just looks grey.
    - `shell`: the frame around the panel and the page.
    - `still`: a small picture of a shot of the showcase tour, in the Shot panel.
    - `shot-glide`, `shot-fade`, `shot-gap`, `shot-new`, `shot-shade`, `shot-tie` and `seam-chip`: the camera's
      row on the timeline, 44 px high and 32 px folded. A line, a dark block or a bare seam is how the film goes from
      one shot to the next, thin dashes a part no shot shows, a dashed shape the shot you are about to add, a dark foot
      under the words on a picture, a line from the chosen shot to its step, and a small button on a seam. `shot-picture`
      is the hairline beside a shot's picture, `pane-cut` the small live picture of what the camera sees, and `shot-ghost`
      the light wash over a shot Kinora wants to change, with its number, while the change waits.
    - `point-mark`: a point of a camera's walk, by its number, on the floor of the machine and in the Shot panel: a
      dark 22 px square with a light edge, the same in both themes, so it reads on floor and steel alike.
    - `tile`: the small square behind an icon of a list, such as in Search. `tile-picture` is a square picture you choose,
      such as a background, with a 12 px corner.
    - `tag`: small chips such as "Soon", through `<Tag>`, in the main font, 11 px. Never for keys. `tag-menu` is one you
      click for a menu, such as "Whole tour" in the title of the parts: its words are in the full text colour. It
      stands there in the place of the count while the stage shows the film, so the title never gets a second row. In
      a slim side its eye goes first, then its arrow, never its words.
    - `stage`: the grid behind a 3D preview. `stage-floor` is the same fill with no lines, for
      a 3D view that draws its own floor grid.
    - `skel`: a grey shape that stands for something still loading, such as the rows of the parts
      card. A slanted light sweeps across it, moved by transform only. `--skel-at` says how far the
      shape stands from its card's left, so every shape of a card shares one sweep.
    - `swatch`, `swatches` and `handle`: colours you pick from, in our own colour picker
      (`ColourInput` in `components/look/colour-picker.tsx`), which looks the same on every system.
      `swatch` is one small chip of a colour, `swatches` a block of them with no gaps and only its
      outer corners round (the grid, the machine's strip and the spectrum), and `handle` the round
      handle you drag on a colour field. A chosen square wears a frame, dark outside and light inside.
      Their colours are the colours you pick, so they are the one place a screen draws any hue.
  - The words in the stage's panels come in three sizes: `text-(length:--fs-note)` 11 px, `--fs-row` 12 px and
    `--fs-name` 13 px, one more each with Text size › Larger (`data-text` on `<html>`). Never smaller than 11 px.
    Every title of a panel or a card there is `--fs-name`. Only the module's name, the title of them all, is one
    step bigger (`--fs-title`, 14 px). All in the main font.
  - The view cube is glass while Transparency is on (`glass` of `<ViewCube>`): you see its far edges, the axes and
    the machine through it, and the names on it stay solid.
  - One corner scale: slim things 3 px (`--radius-sm`, such as a tick's box: a bigger corner turns
    something that small into a pill), the time chip on the timeline 4 px, a step's bar on the
    timeline (`--radius-bar`), tags and tiles 6 px
    (`--radius-md`), controls 8 px (`--radius-lg`: buttons and fields), tab groups 10 px with
    7 px parts (`choices`), a list's rows of two lines or more 10 px too (`row-tall`), the track 11 px (8 px plus its 3 px padding), menus 12 px (8 px plus their 4 px
    padding), cards, floats and the shell 16 px (`--radius-xl`),
    and only the cards of two ideas beside each other on the Concept page 22 px (`idea-card`, its `idea-sheet` 5 px tighter).
    No pills.
  - One spacing scale, set in `@theme` in `globals.css`:
    - `gutter`: the page side padding, 16 px on a phone and 32 px from 768 px up
      (`px-gutter`). The page column `pageColumn` in `page-header.tsx` uses it. A `page-wide` page has more: up
      to 112 px.
    - `card`: 20 px inside cards and dialogs (`p-card`, `px-card`).
    - `stack`: 16 px between cards (`gap-stack`).
    - `section`: 24 px under a page header (`mb-section`).
    - `band`: 56 px, the height of the top bar, panel title and card header (`h-band`).
  - Control heights: a solid button, a field and a `<Segmented>` choice share one height, `--control`:
    30 px plus a 1 px ring, and 36 px in a window under 1024 px wide, for a finger. Small ones are 28 px
    (`size="sm"` and `size="icon-sm"`). A quiet button is 32 px. `size="lg"`, 36 px, is for a page with
    one thing to do, such as the welcome page. A choice that floats on the 3D stage by itself, such as
    "Current / Kinora's" on the film, is `<Segmented floats>`: a frosted `menu` bar of 36 px.
    Everything on the 3D stage (its cards, notes, bars and the Look panel) and in menus uses
    28 px: buttons `size="sm"` or `size="icon-sm"`, inputs the class `h-7`, and a
    `<Segmented size="sm">` (`SEGMENT_SM` inside a menu). A lint rule fails on a button, choice
    or input that misses it in `components/model` and `components/look`. Only the parts tree is slimmer (`tree-row`).
  - The same control is the same component: a one-of-few choice is `<Segmented>`, a card's
    title bar is `<CardHeader>`, a chip is `<Tag>`.
  - A control beside words, such as a switch in a settings row or the button of a page header, stands
    in the middle of them.
  - Optical alignment: line up the icon or the text, not the hit box. A quiet button at an
    edge pulls out by exactly its padding, so its icon or text sits on the edge: `-mr-1.5`
    (6 px) for a 28 px icon button (`size="icon-sm"`), `-mr-2.5` (10 px) on the right of a
    `size="sm"` text button. Measure it: its icon's edge must match the edges above it.
    A button with a leading icon has 2 px less padding on that side.
  - Sharp on every screen: it must look as clean on a plain monitor (1 pixel per CSS pixel) as on
    a Mac's Retina screen. Boxes often land on half pixels, and a plain monitor then smooths each
    edge over two half-lit pixels. So:
    - A box that cuts its contents at a round corner never paints a different colour under them.
      Cut apart, the box's own colour shows as a thin line or a dim corner round the contents.
      Cut the contents and their ground in one go with `clip-path`, or draw the hairline over them, as `studio` does.
      A cut also hides a ring outside the box, so draw that ring on a box around it.
      Never move a ring inside onto a dark fill: there it comes out the grey of the page round it
      and the edge vanishes.
    - A `clip-path` goes through each see-through (`backdrop-filter`) layer by itself, so what is under the glass
      shines out at the corner. Where glass stands over a bright picture, lay the corners over it instead, in the
      colour of the page round it, as `shell` does.
    - A hairline is a ring (`--edge`), never a light fill peeking out from under something.
    - Never centre a box of any size with `-translate-x-1/2` or `-translate-y-1/2`: half of an odd size is half a pixel, and
      all its words go soft. Centre it with its margins (`inset-0 m-auto h-fit`), as a dialog does. Round every other move
      by code to a whole pixel of the screen (`sharp` in `use-window.ts`).
    - Check every new or changed frame, card and picture in a screenshot with
      `deviceScaleFactor: 1`, in light and dark mode, zoomed into a corner.
  - Focus: a 2 px outline, carbon in light mode and white in dark mode (`--ring`). It is an outline, so it
    never fights the recipe shadows.
  - Disabled solid buttons fade, as the 3D look does it. Never fade lime, because faded lime looks olive.
- Lime rules:
  - Lime covers less than 5% of a screen. Never a large background, except brand moments.
  - Lime means "live": motion, the part or step you chose, the playhead, "working". Never decoration, and
    never a button, a switch or a tick. Two colours, two jobs: `--km-primary` (`bg-primary`) is the main
    colour of buttons, switches, checks and focus, carbon in light mode and white in dark. `--km-live`
    (`bg-live`) is the live colour, lime in dark mode and carbon in light, where lime can't be seen.
  - Lime sits on carbon or dark surfaces only. Never on white.
  - No glow, gradient or neon effect around lime.
  - One exception to both: the selected part in a 3D view is see-through lime on every stage, glows
    at its outline and blinks (`marks.ts`), as in the product prototype. The view cube marks the piece
    under the pointer in see-through lime, and so does the marker on the face under the pointer while
    you pick a face (`face-marker.ts`), cool grey on a face that can't be picked.
  - In dark mode the light that runs round the chat's bar while you write (`glow-ring` in
    `globals.css`) is lime. In light mode it is the text colour. It is a 2 px line on the bar's
    own edge, shorter (`glow-short`) on the small bar at the foot of the chat.
- Logo motion is CSS in `@kinemate/design`, because it must run before hydration. Use
  Motion for all other UI animation.
- Motion rules (frequency dictates motion; always respect `prefers-reduced-motion`):
  - Everything moves on one curve, `--ease-fluid`: quick at first, then a long soft stop. The recipes are in
    `apps/web/src/app/motion.css`, so never write a timing into a screen: `pops` for what opens beside a control
    (menus, popovers, tooltips), `rises` and `dims` for a dialog and the page behind it, `arrive` for new
    content in a place that stays, such as another tab, and `flow` (`panels.css`) for the 3D stage.
  - Going to another page swaps it at once, with no wait: the new page's title and blocks come up 10 px, one just
    after the other (`page-body`), and the raised row of the sidebar slides from the old page's
    row to the new one's (`useThumb` with a name). A reload plays none of it.
  - In tabs and `<Segmented>` choices the active indicator or
    button state transitions: the raised thumb slides to the new choice (`segment-thumb`), and
    rows and buttons ease their fill over 150 ms (`item`). Every set of choices with a raised
    chosen one slides this way, such as the theme in the profile menu and the pages on a 3D
    stage: build it with `<Segmented>`, or `useThumb` in `src/hooks/use-thumb.tsx`.
  - Something you drag follows the pointer at once, with no steps and no easing: round the
    value when you let go, not while you pull. It stays under the pointer where you took it.
  - A part's menu is `PartMenu` in `components/model/part-menu.tsx`: a right-click on a row or the
    3D view, a long press on a touch screen (`useLongPress` in `src/hooks/use-long-press.ts`), or
    a row's "...". Its keys hide on a touch screen. The parts card and the part's menu show on
    Model, Look and Motion, and each page adds its own lines to the menu. A right-click on a step
    or a row of the timeline opens the same kind of menu.
  - A thing you point Kinora at has a number: a part from **Add to chat** in its menu, or a part,
    belt or moving group from **@** in the chat's box. The number is the same on its chip
    (`RefBadge` in `components/motion/ref-mark.tsx`), on its pin in 3D and as "@1" in the words,
    yours and Kinora's (`RefMark`), and it stays the same for the whole chat. The badge and the pin
    are in the text colour; only the pin of the number under the pointer is lime. A thing you add drops
    its number from its pin into its chip (`landChip` in `components/motion/land-chip.ts`), into the
    card's box when the chat is open, else into the dock's bar, which opens wide for your words.
  - A question of Kinora's is `Answers` in `components/motion/answers.tsx`, in the chat and on the
    dock's card alike. One answer: a click on an option sends it. Several (`several`): rows you
    tick, then one Send. Questions asked together (`set`) are one card, `QuestionSet`: answer or
    skip to go on, Back to change, and one Send at the last. What Kinora would pick is marked
    "Recommended". The dock's card has the card corner, 16 px, and opens the chat with the icon at
    its top right.
  - Context and popover menus (`ActionMenu`, `ProfileMenu`, AI menu) use static icons.
    Keep animated icons (`lucide-animated` + `useIconHover`) on outer chrome (the
    sidebar, standalone buttons, card actions).
  - One-time milestone transitions (such as finishing `/welcome` onboarding into the main
    app shell) get a brief, cohesive handoff (`markWelcomeHandoff` /
    `consumeWelcomeHandoff` in `components/reveal.tsx`).
  - Theme switching (light/dark) uses the View Transitions API (`applyTheme` in
    `components/settings/theme-picker.tsx`) for a single 180 ms GPU snapshot crossfade.
    Never put CSS `transition: background-color` on surfaces for theme changes.
  - Prefer compositor-only properties (`transform`, `opacity`, `clip-path`). Never
    animate layout properties like `margin` or `padding` on hover.
  - The panels beside the 3D view (Parts; Details, called Part, Step or Look; Chat) each stand on the left, on the
    right or float, and one element stands for each wherever it is (`PanelFrame` in
    `components/model/panel-frame.tsx`). You drag one by its title (`PanelHead`) or by its upright name on a
    side's strip, and the box shows where it lands: a side, half of a side, or beside another panel as a tab. A
    right-click on either lists the same places. The rules are pure functions in `components/model/panels.ts`;
    `usePanels` keeps the state. Where they
    stand is a setting (`panels` in settings.json, with three ready-made layouts in Settings › Appearance and on
    the Display card); widths, the split and folds stay in the browser. A folded side leaves a 32 px strip of
    upright names. In a window under 1080 px they all float, and on a phone they are drawers.
  - What floats on the stage keeps to its free part: `model-stage.tsx` moves each thing by its own `transform`, by how much
    the panels and the timeline take (`left`, `right` and `dockRoom`), and `flow` makes it glide. Never put such a number in a
    CSS variable on the stage: each move of an edge would make the browser work out thousands of elements anew.
    The 3D view lies under everything, and Fit keeps the machine in the free part (`covered`).
  - A long list is drawn a few rows first and the rest just after (`useGrowing` in `src/hooks/use-growing.ts`), so the
    click that opens it is answered at once. What a shut panel holds is not drawn (`content-visibility` in `panels.css`).
  - While the chat is shut, its bar always stands at the foot of the free part, for a viewer too.
  - Panels and cards glide with `GLIDE` in `src/lib/glide.ts`, next to a `transition-*`
    class. On a page that starts a 3D view, move them with `transform` and opacity only: a
    busy page makes anything else stutter. A page that changes what the one before showed,
    such as the sidebar, slides it from where it was. A reload never plays a slide.
  - A list you put in order by hand is Motion's `Reorder` with `ReorderGrip` and `GLIDES_HOME` from `components/reorder-grip.tsx`: the
    grip, its arrow keys, and how the others make room.
  - A width or height you drag is `useResizeEdge` in `src/hooks/use-resize-edge.ts`, on a thin strip that wears
    `pull-edge` (`panels.css`): a soft light on its line follows the pointer, the same on the sidebar, the sides
    of the 3D view, their halves and the timeline. The light stands on the panel's own ground, never on the 3D
    view. The drag itself has no easing; a double-click or an arrow key glides to the new size.
- `@kinemate/design` generates its SVG files, its `theme.css`,
  `apps/web/src/app/icon.svg` and the drawn background tiles in `apps/web/public/tiles/`
  (`src/tiles.ts`). Never edit them by hand. Regenerate them with
  `pnpm --filter @kinemate/design assets`.

## Branches and pull requests

- Small changes (fixes, docs, config) go straight to `main`.
- Big features get their own branch and a pull request:
  - Branch from an up-to-date `main`, named `<type>/<short-name>`, for example
    `feat/step-import` or `fix/lock-timeout`.
  - Write the PR title in commit-message format. It becomes the commit message when the
    PR is squash-merged.
  - The PR description has the sections Why, What changed, How it was tested and Notes,
    with screenshots for UI changes. Write each paragraph and bullet on one line:
    GitHub shows every line break in PR text, so never hard-wrap it.
  - Merge only when the automatic checks pass. Use squash merge, then delete the branch.
  - The squash commit: the PR title plus ` (#<number>)` as the subject, and a short body
    that says why the change was made, following the commit message rules below. Replace
    GitHub's default list of commit subjects. Write the body to a file and merge with
    `gh pr merge <n> --squash --subject "<subject>" --body-file <file> --delete-branch`.

## Commit messages

Use [Conventional Commits](https://www.conventionalcommits.org/): `type(scope): subject`.

- **Types:** `feat`, `fix`, `docs`, `refactor`, `test`, `perf`, `chore`, `ci`.
- **Scope (optional):** the area the change touches: `web`, `design`, `viewer`,
  `schema`, `worker`, `toolbox`, `test-machines`, `ci` or `deps`. Leave it out when a
  change spans the whole repo or several areas.
- **Subject:** imperative and lowercase ("add", not "added" or "Adds"), no full stop,
  72 characters at most.
- **Breaking change:** add `!` after the type or scope, for example `feat(schema)!: ...`.
- **Body (optional):** add one after a blank line when the reason isn't obvious from the
  subject. Explain why, not how. Wrap lines at 72 characters, as git, Linux, React,
  Next.js and uv do: `git log` shows lines exactly as written.
- **No AI lines:** never add `Co-Authored-By`, "Generated with" or other AI lines to
  commits, squash messages or pull requests. Outside contributors say which AI tool helped
  in the AI disclosure part of the pull request template instead.
- No emoji.

Examples:

```
feat(web): add STEP import screen
fix(worker): release builder lock after crash
chore: set up pnpm monorepo with Next.js 16 web app
```
