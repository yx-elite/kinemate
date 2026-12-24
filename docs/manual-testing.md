# Manual testing

Automatic checks (`pnpm test`, `pnpm test:race`, `pnpm e2e`) cover most of Kinemate.
While you build, `pnpm test:changed` and `pnpm e2e:changed` run only the tests your change can
touch: see "Run only the tests your change can touch" below. Some
behaviour needs a person and real time, such as a builder that crashes and a 2-minute
takeover. This guide shows how to check it on one computer.

## Run two people on one computer

Kinemate has no server. Each person runs their own copy of the app, and they share files
on a team drive. To act as two people, run the app twice:

```
pnpm build
pnpm two-people
```

- **Engineer A** opens at http://127.0.0.1:3301.
- **Engineer B** opens at http://127.0.0.1:3302.
- Each one keeps its own settings and recent list. Both use the folder
  `.cache/manual-test/shared` as their team drive.
- Delete `.cache/manual-test` to start again from nothing.

Run `pnpm build` again after every code change. `pnpm two-people` runs the last build.

### Close, crash and restart

While it runs, press a key in the same terminal:

| Key | What happens | Like |
|---|---|---|
| `a` / `b` | Closes Engineer A or B gently. Press it again to start them again. | Quitting the app |
| `A` / `B` (Shift) | Crashes Engineer A or B. | The app being killed, or a power cut |
| `q` or Ctrl+C | Closes both gently and stops. | |

A gentle close frees the person's locks first, so the other person can build at once. A crash
frees nothing, so the other person sees a countdown. The terminal says which one happened.

The keys work the same on macOS and Windows. The script asks the app to quit over a private
channel (IPC), because on Windows a signal can't ask politely: it ends the app at once.

## Run only the tests your change can touch

On your computer, run the changed tests while you build. CI runs the full suite on every pull
request. Never merge on red.

```
pnpm test:changed
pnpm e2e:changed
```

- `pnpm test:changed` runs the unit tests that your changes reach, against `origin/main`.
  Vitest follows the imports, so a test runs when a file it loads changed. Changes you have
  not committed count too.
- `pnpm e2e:changed` lists the files you changed against `origin/main`, committed or not, and
  turns them into areas with the map in `apps/web/e2e/areas.mts`. It prints the areas it picked
  and which files made it pick them, then runs the browser tests tagged with those areas, and
  every test file you changed yourself. A changed browser test helper, such as
  `e2e/provider.ts`, runs every test file that imports it. It never runs the `@local` tests.
  When no change touches a browser test, such as a change to the docs only, it says so and runs
  nothing.
- A change in a place every page shares, such as the layout, `globals.css`,
  `packages/design`, `packages/schema`, `packages/workspace`, the Playwright config or a
  browser test helper no test file imports, picks every area.
- A file you moved counts at its old place and its new one.
- `pnpm e2e:changed --area chat,settings` runs the areas you name instead. Other arguments go
  to Playwright, such as `--list` to see which tests it would run. Your own `--grep-invert`
  joins the one that leaves out the `@local` tests.
- To run the browser tests of two copies of this repository at the same time, give one of them another
  port: `KINEMATE_E2E_PORT=3200 pnpm e2e`. It also uses the ports 10 and 20 higher, so stay 30 apart.
  Two runs in one copy never work: they share their test files.
- Run `git fetch origin` now and then, so `origin/main` is new. An old one makes the list of
  changed files longer than it is.

Every browser test has at least one area as a tag, such as `{ tag: ["@motion", "@chat"] }`. The
areas, and which folders belong to them, are in `apps/web/e2e/areas.mts`. `pnpm lint` fails when
a test has no area, or a tag that is no area. When you add a folder that only some pages use,
add it to the map; a file the map doesn't know under `apps/web` or `packages` picks every area.

## Run the browser tests on a slow computer

The CI machines are slower than a developer's computer, and they draw 3D without a graphics
chip. A test that waits too short, or a screen that keeps the processor busy, passes on a fast
computer and fails there. When a test runs out of time on CI, or after a change to the 3D
view, see it on your own computer:

```
pnpm e2e:slow
```

It builds the app at full speed, then runs `pnpm e2e` while busy loops take the processor
away: two loops for every core. Add a file name to run one file, such as
`pnpm e2e:slow e2e/model.spec.ts`. Use the computer as little as you can while it runs.

Two loops per core is a measured choice. Two tests print how long a step took, and the same
steps were timed on a Mac with an Apple M4 (10 cores):

| | Parts tree shown | A teammate sees the tree and the preview |
|---|---|---|
| CI, macOS and Windows | 2.0 s | 3.6 to 6.2 s |
| `pnpm e2e` | 0.8 s | 1.8 s |
| 1 loop per core | 1.3 s | 4.0 s |
| **2 loops per core** | **1.8 s** | **5.8 to 7.8 s** |
| 4 loops per core | 3.3 s | over 30 s, the test fails |

The whole run then takes 4.3 minutes, and 4.2 to 5.3 minutes on CI.

The run fails when a test passes but takes more than half of its own time limit, and it names the
test and its time. Half is the line because CI machines differ: a test needs room to be slower
there. `pnpm e2e` and CI use the same check (`apps/web/e2e/time-budget.ts`) with more room: they
warn above half and fail above 80%.

With two loops per core, the preview that kept turning without a graphics chip fails a test,
as it did on CI. `pnpm e2e` passed with it.

What it does not do:

- The numbers above belong to that one Mac. On another computer, time the two steps again
  and change `BUSY_PER_CORE` in `apps/web/scripts/e2e-slow.mjs` until they match CI.
- CI machines differ from run to run, by a third or more. A test that needs 24 of its 30 s
  here can still run out of time there. Keep tests short.
- It reads 3D tests about half as slow as CI, because your computer still draws 3D with its
  graphics chip. See `docs/slow-tests.md`.
- It does not stand in for Windows. A test that fails only there is found from its
  recording: see "Automatic checks" in `AGENTS.md`.

## One builder at a time

How the lock works, with diagrams: [Builder lock](builder-lock.md).

### Set up a shared module

1. As Engineer A, make a workspace in `.cache/manual-test/shared`, then add the module `Infeed`.
2. As Engineer B, open the same workspace with **Open folder…**.

### Only one person builds

1. As Engineer A, open Infeed and select **Start building**. The chip says "Building: you".
2. As Engineer B, open Infeed. The chip says "Building: Engineer A", and the bar says "You can look, but
   not change".
3. As Engineer B, open another module. Engineer B can build it while Engineer A builds Infeed.

### Watch the builder's changes

1. With Engineer A building Infeed, open its Look page as Engineer A and as Engineer B, side by
   side.
2. As Engineer A, change the light. Within a few seconds Engineer B's page shows it, with no
   reload. The same goes for a step on the Motion page, and for a version saved on the Versions page.
3. As Engineer B, try another light, then let Engineer A change the light again. Engineer B keeps
   their try. **Reset** shows Engineer A's newest light.

### Close the app while building

1. With Engineer A building Infeed, press `a` to close Engineer A gently.
2. As Engineer B, watch Infeed. Within a few seconds the chip says "Nobody is building", with no
   countdown.
3. Press `a` again to start Engineer A again.

### Take over after a crash

1. With Engineer A building Infeed, press `A` to crash Engineer A.
2. As Engineer B, watch Infeed. After about 20 seconds a countdown starts. After about 2 minutes,
   **Take over** turns on.
3. Select **Take over**. Engineer B's chip says "Building: you".
4. In the module folder, `lock.json` records Engineer B as the builder, taken over from Engineer A.

### Resume after a crash

1. With Engineer A building Infeed, press `A` to crash Engineer A.
2. As Engineer B, wait for the countdown to start.
3. Press `a` to start Engineer A again. Within a few seconds, Engineer A's Infeed page says
   "Building: you, checking", with a 20-second countdown.
4. When it ends, the chip says "Building: you, stopped". Select **Resume building**. Engineer A
   builds again, without the 2-minute wait.
5. As Engineer B, the countdown goes away within a few seconds, and the chip says
   "Building: Engineer A".

### One window builds

1. As Engineer A, open Infeed in two browser windows.
2. Start building in the first window. The second one says "Building: you, in another
   window", and its edit controls are off.
3. In the second window, select **Build in this window**. Building moves without a
   takeover.

### Recover from leftover files

A crash at the wrong moment can leave files behind in the module folder
(`<workspace>/modules/<module>/`). The module must still unlock after 2 minutes.

**A half-finished takeover:**

1. Engineer B builds Infeed. Press `B` to crash Engineer B.
2. In `lock-beats/`, find Engineer B's heartbeat file, `<token>.json`. Make an empty file next to it
   named `<token>.ending.0`.
3. As Engineer A, open Infeed. **Take over** turns on after about 2 minutes and works. Afterwards,
   the `.ending` file is gone.

**A broken lock file:**

1. Engineer B builds Infeed. Press `B` to crash Engineer B.
2. Empty `lock.json`: on macOS run `: > lock.json`, on Windows run
   `Clear-Content lock.json`.
3. As Engineer A, open Infeed. The chip says "Building: unknown" with a countdown.
   **Take over** works after about 2 minutes.
