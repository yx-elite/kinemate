# Desktop app

Kinemate also comes as an app for macOS and Windows, so a person can install it like any other
program: no Node, pnpm, Python or terminal of their own. The app is a window around the same web
app. The code lives in `apps/desktop` (`@kinemate/desktop`), with Electron.

## How it works

1. `main.cjs` opens the window at once, with "Starting Kinemate...", so a slow first start never
   looks like nothing happened.
2. It starts the helper, the Next.js server of `apps/web`, with Electron's own Node
   (`ELECTRON_RUN_AS_NODE`), on `127.0.0.1:3210`. What the helper says goes to `helper.log` in the
   app's log folder (`~/Library/Logs/Kinemate` on macOS, `%APPDATA%\Kinemate\logs` on Windows).
3. When the helper answers, the window opens Kinemate. When it stops or takes more than 3 minutes,
   a box says why and where the log is.
4. Two settings point the helper at the app's own programs: `KINEMATE_PYTHON` at the private
   Python, which runs the worker and the tool box, and `KINEMATE_PACKER` at the packer.
5. A link that leaves Kinemate, such as "Report on GitHub", opens in the person's own browser.
6. Closing the window quits the app and stops the helper.

## What the app carries

Everything sits in `resources/bundle` of the installed app, built into `apps/desktop/.cache/bundle`:

- `web/`: the helper as Next.js builds it alone (`output: "standalone"`, only with
  `KINEMATE_DESKTOP=1`), with the page files and pictures. pnpm finds packages through links, which
  installers drop, so `flatten.mjs` turns it into one plain `node_modules` of real copies. A package
  with native files comes whole from the repo's own packages, because the system loads some of its
  files unseen. On Windows, `visual-cpp.mjs` puts the Visual C++ runtime beside each native file
  that needs it: a new PC has none.
- `pack.mjs`: the packer (`packages/geometry/src/pack/main.ts`) as one file, built with esbuild.
- `python/`: a copy of the Python that uv installed for the repo, with the worker and the tool box
  as built packages, and the packages they use at the versions in `uv.lock`. VTK comes only because
  OpenCascade lists it: on macOS it keeps only the libraries OpenCascade links to.

## Build it

From the repo root, after `pnpm install` and `uv sync`:

```sh
pnpm --filter @kinemate/desktop build:web      # the helper and the packer
pnpm --filter @kinemate/desktop check          # check the bundle
pnpm --filter @kinemate/desktop build:python   # the private Python, checked alone
pnpm --filter @kinemate/desktop start          # open it, without an installer
pnpm --filter @kinemate/desktop dist           # the installer, in apps/desktop/.cache/dist
```

macOS builds a `.dmg`, Windows a one-click installer (`.exe`) that installs for one person in
`%LOCALAPPDATA%\Programs\Kinemate`. Each system builds its own. The app is not signed yet, so macOS
asks before the first start.

## Checks

`check-app.mjs` runs the bundle the way the app does, so a broken one stops the build instead of
reaching someone's computer:

1. every native file loads;
2. the helper starts and the main pages and helper routes answer;
3. the private Python imports every module of the worker and the tool box, cut off from the repo;
4. the test conveyor goes all the way to a 3D model, through the private Python and the packer.

`node apps/desktop/check-app.mjs <bundle> <Kinemate program>` checks a packed or installed app.

`.github/workflows/desktop.yml` builds both installers on GitHub's Mac and Windows computers, and
keeps them for 7 days on the run's page. It runs on pull requests that change the app or a lock
file, on every push to `main`, and by hand from the Actions tab. On Windows it installs the app as a
person does, then hides Windows' own Visual C++ runtime and checks the installed app as a new PC
would. GitHub's computers have that runtime, so without hiding it the check would pass on an app
that fails for a new user.

## Not yet

Signing and notarizing, updates, its own icon, a free port instead of 3210, one window at a time,
and a smaller VTK on Windows.
