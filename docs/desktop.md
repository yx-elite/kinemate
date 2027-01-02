# Desktop app

Kinemate also comes as an app for macOS and Windows, so a person can install it like any other
program: no Node, pnpm, Python or terminal of their own. The app is a window around the same web
app. The code lives in `apps/desktop` (`@kinemate/desktop`), with Electron.

## How it works

1. `main.cjs` shows the start screen at once, so a slow first start never looks like nothing
   happened. See [The start screen](#the-start-screen). Only one Kinemate runs at a time: a second
   start brings the open window to the front. On a new computer the app's window is small,
   1120 × 740, in the middle of the screen, because the welcome page comes first. It grows to
   1400 × 900 once you go into the app (`followWelcome` in `window.cjs`). A window you made fill the
   screen stays as it is. Both windows open on the screen the pointer is on.
2. While Electron still gets ready, it starts the helper, the Next.js server of `apps/web`, with Electron's own Node
   (`ELECTRON_RUN_AS_NODE`), through `helper.cjs`, on `127.0.0.1`. The port is 3210, or the next
   free one up to 3229 when another program has it, else any free one. The page remembers its layout
   per address, so the app keeps one port while it can. What the helper says goes to `helper.log` in
   the app's log folder (`~/Library/Logs/Kinemate` on macOS, `%APPDATA%\Kinemate\logs` on Windows).
3. When the helper answers, the app's window draws the first page out of sight, and then takes over
   from the start screen. When it stops or takes more than 3 minutes,
   a box says why and where the log is, and Kinemate quits. The same box comes when the helper stops
   by itself later, while the app is open: no page works without it.
4. Two settings point the helper at the app's own programs: `KINEMATE_PYTHON` at the private
   Python, which runs the worker and the tool box, and `KINEMATE_PACKER` at the packer. A third,
   `KINEMATE_APP_VERSION`, says the version of an installed app, for Settings › About and bug reports.
5. A link that leaves Kinemate, such as "Report on GitHub", opens in the person's own browser. Kinemate
   itself has one window: a ⌘-click, a Ctrl-click or the middle button on a link opens the page in it, a
   module in its own tab.
6. A right-click in a field you can write in opens the system's own menu: Undo, Redo, Cut, Copy, Paste and
   Select All (`field-menu.cjs`). On selected words it has only Copy. The words are Kinemate's, not the ones of
   Electron's roles, which are always English. Where the page has a menu of its own, it calls `preventDefault`, and
   none of this opens. So a right-click handler round a text field must let the field's click through (`typing`).
7. Closing the window quits the app, and quitting closes the window first (`last-saves.cjs`). A page sends an edit that
   still waits to be saved as it goes, so the helper must answer that before it stops. Two seconds at most: a page that
   hangs or a slow drive never keeps Kinemate open.
8. The app then asks the helper to quit over an IPC channel, on Windows too: the helper stops its workers
   and AI runs and frees its locks, so others can build at once. A helper that hangs is ended after
   8 seconds, with every program it started, also the workers it starts in process groups of their own.
   When you open Kinemate again in that time, it opens anew once it is gone, and in the new version when
   one waits.
9. When the app ends without asking, such as by Force Quit or Task Manager, the IPC channel closes,
   and `helper.cjs` makes the helper quit the same way. No helper is left holding the port or locks.
10. The app looks for a new version once its window shows, or after 10 seconds of a slow start, and then
   every 4 hours (`updates.cjs`). See
   [Updates](#updates).
11. At the first start of each installed version, once its window shows, the app loads the worker's geometry code in the
   background, at low priority, and lets it go again (`first-load.cjs`). macOS checks a library of that size before it loads
   for the first time, which takes 10 to 50 seconds, and a virus scanner on Windows may do much the same. So the first import
   need not wait for that. An import that comes earlier shares the check and is no slower for it. Quitting stops it and
   waits until it is gone, a second at most, and then it comes again at the next start. `first-load.json` in the app's data
   folder holds the version that is done, also after a load that failed. `first-load.log`, beside `helper.log`, says why.

## The graphics chip

Windows often runs an app on the slow chip of a laptop with two, unless the app asks for the fast one. So on
Windows `main.cjs` gives Chromium the switch `force_high_performance_gpu` before Electron is ready, and the 3D
view, ray tracing and the video use the fast chip.

- It costs battery: the fast chip stays awake while Kinemate is open. There is no setting for it.
- With one chip or none, Chromium ignores the switch. Macs with Apple chips have one, so they don't get it.
- When the driver of the fast chip keeps failing, Chromium goes on without a graphics chip, not with the slow one. Start
  Kinemate with `--force_low_power_gpu` to use the slow chip: that switch wins over ours.
- To see which chip works, look at Task Manager › Performance while a video is made.

## The start screen

`start.cjs` opens it and `start/` holds its page: a machine at work on a floor grid, the version, the
licence, what is new, and one bar.

- Its width is 40% of the screen's, from 680 to 960 px, and everything in it grows with it.
- The bar follows the three real steps: the engine, the workspaces and the first page. How long each
  took is kept in `start-times.json`, so the next bar runs evenly. After 8 seconds in a step it says
  that this start takes a little longer.
- The news comes from `whats-new.json`, with one list for each minor version, such as `"0.2"` for
  0.2.0 and 0.2.1. It names the lines, and their words are in `packages/words/src/en/desktop.ts`, under `news`. Write a
  line as what a person can now do, with what stands out between two stars: `**Share** a machine as one file`. It shows
  four and counts the rest.
- It is in the language you picked, else the computer's (`language.cjs`, see [languages.md](languages.md)).
- The machine is a film for each theme, drawn from Kinemate's own 3D view, with its ground in it. With
  less motion asked for, only its first picture shows.
- `pnpm --filter @kinemate/design assets` writes its colours (`theme.css`) and the logo. Never edit
  them by hand.

## The top row and its tabs

The app hides the system's title bar, and the page draws the window's top row itself, 40 px high
(`apps/web/src/components/desktop/`). In a browser there is no row: the page only draws it when the
app's bridge (`window.kinemateDesktop`) is there.

- **Tabs.** Each tab is one module you have open, with the icon of the page it shows and its name. Two
  tabs with one name say their workspace too, and any tab says it when you point at it. All tabs have
  one width, 200 px. When they no longer fit they share the row evenly, down to 84 px each, and then
  the row scrolls. Workspace, Settings and every other page have no tab: the sidebar leads there, and no
  tab is raised. A link to a module shows its tab, or opens one: right after the tab you came from, or at the end when you came from
  another page. A tab remembers the page of the module it showed. "+" opens Search, to pick a module.
- **What Kinora does.** A tab ends with a small sign of what Kinora does on its machine: moving dots, an
  amber dot, a green dot or a red one (see [ai-runs.md](ai-runs.md#several-machines-at-once)). It stands where the
  "x" shows while you point at the tab, so no tab moves. A folded group shows the sign that needs you
  most of the tabs it hides, in the place of their number.
- **The tab that shows follows from the page's address**, so every link, the search and the
  shortcuts work as before. Which tabs are open, their order, pins and groups are layout: the
  browser keeps them under `km-tabs` (`apps/web/src/lib/tabs.ts`), and they are there again after a
  restart.
- **Pins and groups.** A pinned tab stands first, in no group, with no "x". A group has a name and a
  small dot in a colour of its own. A click on the name folds it: then only the tab you look at still
  shows. You put a tab in a group from its menu or with a drag, and drag the name to move the whole
  group. A group with no tab left is gone. `settle` in `tabs.ts` keeps these rules after every change.
- **The menu.** A right-click on a tab opens a new tab right after it, loads its page again, pins it,
  puts it in a group, and closes it, the others or those to its right. Arrange tabs gives each workspace
  with two or more loose tabs a group (Group by workspace), sorts by name, or undoes all groups. A pinned tab
  closes only when you ask for that tab. A right-click on a group's name renames, folds, undoes or
  closes the group.
- **Keys.** Ctrl+T or ⌘T opens a new tab, Ctrl+W or ⌘W closes the tab (never the window), Ctrl+R or ⌘R loads
  its page again, Ctrl+Tab and Ctrl+Shift+Tab go round the tabs, and Ctrl or ⌘ with 1 to 9 picks one
  (9 is the last). Ctrl+Shift+T or ⇧⌘T opens the tab you closed last again, then the one before it, for as
  long as the window is open. The middle button closes a tab too, and a drag moves it. The shortcuts
  panel ("?") lists these keys only in the desktop app.
- **A module renamed or deleted** here or by a teammate: its tab takes the new name, or closes. The
  row asks the helper every 30 seconds, and at once after a rename or a delete in this window.
- **The window.** The row's empty part moves the window, and a double-click on it is the system's own. The
  system draws the window's buttons itself, on top of the page (`chromeOptions` in `apps/desktop/window.cjs`).
  So the window can always be closed, also when a page fails or before one is there. On a Mac the three
  buttons stand at the row's left (the row leaves them 80 px, except in full screen). See the next part for Windows.
  A page that fails for a reason nobody expected (`error.tsx`) keeps the row, so the window can still be moved.
- A page keeps nothing alive when you switch tabs: the tab comes back to the same address, and the
  page loads again.

The browser tests stand in for the bridge (`apps/web/e2e/desktop.spec.ts`, area `@desktop`). They never show the
system's buttons.

### The window's buttons on Windows

Minimise, maximise and close are Windows' own (`titleBarOverlay`), as high as the row and up to the window's right
edge. Windows 11 shows its layouts when you point at maximise only if the window answers that maximise is there, and
Electron does that for these buttons. Buttons drawn by the page can't.

- **Room.** The row ends where the buttons start: the system says how wide the rest is (`titlebar-area-width`), and
  `window-row` in `desktop.css` keeps to it. Until it has said so, the row leaves 138 px. What a page puts in the top right
  corner lies under the buttons, so a dialog never comes up higher than the row (`--dialog-air`).
- **Colours.** Nothing is painted behind them, so the page shows through and its ground is always right, also
  where a dialog dims it. Their signs have the colour of the page's words. They don't dim with the page, because
  they still work. Close turns Windows' own red.
- **Theme.** The page says which theme it shows (`showsTheme`), and `followTheme` hands it to Electron for all that
  Windows draws, so signs and the fill under the pointer change at once. In one of Windows' contrast themes
  the signs take the system's colour for text.

## What the app carries

Everything sits in `resources/bundle` of the installed app, built into `apps/desktop/.cache/bundle`:

- `web/`: the helper as Next.js builds it alone (`output: "standalone"`, only with
  `KINEMATE_DESKTOP=1`), with the page files and pictures, and the page that goes into every shared file
  (`.share-player/`, see [share.md](share.md)). pnpm finds packages through links, which
  installers drop, so `flatten.mjs` turns it into one plain `node_modules` of real copies. A package
  with native files comes whole from the repo's own packages, because the system loads some of its
  files unseen. On Windows, `visual-cpp.mjs` puts the Visual C++ runtime beside each native file
  that needs it: a new PC has none.
- `pack.mjs`: the packer (`packages/geometry/src/pack/main.ts`) as one file, built with esbuild.
- `python/`: a copy of the Python that uv installed for the repo, with the worker and the tool box
  as built packages, and the packages they use at the versions in `uv.lock`. OpenCascade comes from
  `cadquery-ocp-novtk`, the build of it without VTK. Its twin `cadquery-ocp` is the same OpenCascade, but needs
  VTK's libraries to load, which our code never uses and which made the app much bigger.
- Not in it: what the builds bring along but the app never uses, such as pip, Tcl/Tk, types for editors, tests and
  our own sources (`leave-out.mjs`). That is 4 in 10 files, and each one costs time at every install on
  Windows. When a package starts to need one of them, the checks below fail and name it: take it off the list.
- `words.cjs`: the app's own texts, for its start screen, its menu and its messages, in every language.
- `helper.cjs`: starts the helper and makes it quit when the app is gone.

The private Python sits inside the signed app, and a file written there breaks the app's seal: macOS
then refuses to open it. So the build compiles all of its Python code ahead, in a form Python trusts
without reading the source again, and a `sitecustomize.py` tells it never to write what it compiles,
whichever program starts it. For the same reason the helper keeps what Next.js caches in memory only
(`isrFlushToDisk` in `apps/web/next.config.ts`): else a browser that asks for the app's icon makes it write a file.

## The licences it carries

`ThirdPartyNotices.txt` stands beside the bundle, in the app's resources folder. It holds Kinemate's own
licence and [NOTICE](../NOTICE), a list of everything from others that ships, and the full text of each
licence once, with the packages it is for over it. `dist` makes it new each time (`build-notices.mjs`), so nobody
writes it by hand and it never goes into git. Electron and Chromium bring their own files,
`LICENSE.electron.txt` and `LICENSES.chromium.html`: beside it on a Mac, beside `Kinemate.exe` on Windows.

- **From npm**: every package our own ones depend on, as pnpm installed them. The build melts most of them into a
  few files, so no folder says which ones ship. A few of the names only help another package and are not in the app.
  A build tool that leaves something of its own in the app, such as a font, is named in `build-notices.mjs`: add
  the next one there.
- **From the private Python**: every package in it, and the Rust ones built into them.
- **By hand**: `licences/libraries.json`, for libraries that ship inside another package with no licence text,
  such as those of OpenCascade, libvips and Python itself. Each has its version, its source and its texts, taken
  from there. A package with no licence file gets the standard text in `licences/standard`, with its author.

The build stops, and says why, in three cases. The licences we take are in two short lists at the top of `licences.mjs`:

- **A package has no licence we can find.** Look for it at its source, and write it down in `libraries.json`.
- **A licence is not on the lists.** Add a new permissive one to `ALLOWED`. Any other one is a decision, not
  a fix: `BY_NAME` allows it for that one package only. Ask first, and never add GPL or AGPL without an exception that allows us to ship it.
- **`libraries.json` no longer fits**, after an update of OpenCascade, libvips or numpy. Look at which
  libraries the new version holds, take their texts from their own sources, and change the versions.

## Build it

From the repo root, after `pnpm install` and `uv sync`:

```sh
pnpm --filter @kinemate/desktop build:web      # the helper and the packer
pnpm --filter @kinemate/desktop check          # check the bundle
pnpm --filter @kinemate/desktop build:python   # the private Python, checked alone
pnpm --filter @kinemate/desktop start          # open it, without an installer
pnpm --filter @kinemate/desktop dist           # the icons, then the installer, in apps/desktop/.cache/dist
```

The screens and the private Python must be from the same code, or Kinora's tools may not start. So
each build notes a fingerprint of the Python code (`same-code.mjs`), and `start` first compares the
two (`build-changed.mjs`). When they differ, it builds what is older than the code again.

macOS builds a `.dmg` and a `.zip` (the zip is what updates download), Windows a one-click
installer (`.exe`) that installs for one person in `%LOCALAPPDATA%\Programs\Kinemate`. Each system
builds its own. A local build is signed only when your keychain holds a Developer ID certificate.
Every file is named the same way: name, version, system and chip, such as
`Kinemate-0.1.0-win-x64.exe` and `Kinemate-0.1.0-mac-arm64.dmg`. For now the app is built for
Windows on x64 and for Macs with Apple chips.

### The Windows installer

electron-builder makes it with its own script. Two files in `apps/desktop/installer` change the slow part, because a
virus scanner looks at every file that is written, and the script wrote each of them twice:

- `installer.nsh`: the old version's `resources` folder, which has nearly all files, goes into the installer's temp folder
  in one move. The uninstaller of the old version takes away the rest. What is in the temp folder is deleted
  at the very end, when the new Kinemate is open already. So both versions need room at the same time: with less than 1.5 GB
  free the old uninstaller takes everything away first, slower, as electron-builder does.
- `unpack.nsh`: the new version is unpacked beside its place, in `Kinemate.new`, and then moved there in one step. So an
  install that is stopped in the middle never leaves half an app there. When it can't be moved, the files are copied, as
  electron-builder does. The unpacker gives no error on a full disk, so then half an app is still possible.

`unpack.nsh` takes the place of a macro of electron-builder's, `extractUsing7za`. After an update of electron-builder,
compare the two. The build fails when that macro is gone. On a Mac with an Apple chip the installer only builds with
`-c.toolsets.nsis=1.2.1`, and nothing but Windows can run it.

The icons come from the design package (`app-icon-mac.svg` and `app-icon-windows.svg`, made with
`pnpm --filter @kinemate/design assets`). `dist` first draws them into 1024 px PNG files with
Electron (`icons.cjs`), and the installer builder makes every other size from those.

## Checks

`main.test.ts` and `updates.test.ts` run the app's own files in `pnpm test`, in plain Node with a
stand-in for Electron (`test/stand-in-electron.ts`): no window opens, and a small program plays the
helper.

`check-app.mjs` runs the bundle the way the app does, so a broken one stops the build instead of
reaching someone's computer:

1. every native file loads, and so do the app's own texts;
2. the helper starts as the app starts it, and the main pages and helper routes answer. It quits
   when asked, and on its own when its app is ended by force;
3. the private Python imports every module of the worker and the tool box, cut off from the repo;
4. the test conveyor goes all the way to a 3D model, through the private Python and the packer;
5. a packed or installed app has `ThirdPartyNotices.txt`, with the names that must be in it, and Electron's own two files;
6. none of this changed a file of the bundle, and a signed Mac app still has a valid signature.

`check-update.mjs` proves an installed app updates itself. It offers the same installer under a
higher version number from a web server on the same computer, and waits for the app to download it,
quit, and install it: `node apps/desktop/check-update.mjs <dist folder> <installed Kinemate program>`.
GitHub's Windows computer runs it after the new-PC check, and a signed Mac build runs it too.

`check-window.cjs` opens the app's window on Windows and asks it, as Windows does, what is at the place of each button.
It fails when maximise no longer says that it is maximise, such as after an update of Electron: then
Windows 11 shows no layouts. GitHub's Windows computer runs it after the bundle's check.

`node apps/desktop/check-app.mjs <bundle> <Kinemate program>` checks a packed or installed app.

`.github/workflows/desktop.yml` builds both installers on GitHub's Mac and Windows computers, and
keeps them for 7 days on the run's page. It runs on pull requests that change the app or a lock
file, on every push to `main`, and by hand from the Actions tab. On Windows it installs the app as a
person does, then hides Windows' own Visual C++ runtime and checks the installed app as a new PC
would. GitHub's computers have that runtime, so without hiding it the check would pass on an app
that fails for a new user.

## Signing

macOS opens an app from the internet only when it is signed with a Developer ID certificate and
notarized: Apple checks it for harm and stamps it. Updates on macOS also need a signed app. The app
runs with the hardened runtime, which notarizing needs, and `entitlements.mac.plist` lists the four
things it may still do: build code while it runs (Electron's JavaScript engine), write code into
memory (some Python packages, such as cffi), load libraries signed by others (Python packages), and
use the microphone (voice). macOS still asks you before Kinemate hears anything.

`.github/workflows/desktop.yml` signs and notarizes on pushes to `main`, version tags and runs by hand,
once these repository secrets are set. Pull requests stay unsigned, so they stay quick.

| Secret | What it is |
|---|---|
| `MAC_CERTIFICATE` | the Developer ID Application certificate with its key, a `.p12` file, in base64 |
| `MAC_CERTIFICATE_PASSWORD` | the password set when the `.p12` was exported |
| `APPLE_ID` | the Apple account's email |
| `APPLE_APP_SPECIFIC_PASSWORD` | an app-specific password of that account, for notarizing |
| `APPLE_TEAM_ID` | the 10-character Team ID, under Membership details |

Without them the Mac app is packed unsigned, as before. A signed run checks that running the app
leaves its seal unbroken, that macOS accepts it (`spctl`), and that it updates itself.

The Windows app is not signed yet: Windows shows "Windows protected your PC" on the first start, and
"More info" then "Run anyway" opens it. Signing for Windows comes from SignPath Foundation after the
first public release.

## Updates

`updates.cjs` uses electron-updater. It reads the newest release of this repository on GitHub,
downloads it quietly, and installs it when the app quits. Once it is ready the page shows a notice,
and Restart installs it at once: the app first closes its window and stops the helper, as when you
quit, so the installer finds none of the app's programs running. While a version waits, no newer one is
downloaded: it would take the place of the file the notice names. The app finds it after the restart.
What the updater does goes to `updates.log`, beside `helper.log`.

On Windows, Restart shows the installer's own small window with a bar, so nobody looks at an empty screen, and then the
new version opens (`quitAndInstall(false, true)`). A plain quit installs the waiting version in silence, and nothing
opens by itself. Kinemate can't be opened while an update installs: the installer closes the old one, and until the new one is there whole there is none.
The version you have starts the update, so a change to `updates.cjs` shows only from the update after the one that brings it.

The page asks through `preload.cjs`, which gives it `window.kinemateDesktop`: `updateReady()`,
`onUpdateReady(listener)` and `restartToUpdate()`, and the system and how the window stands for the
top row. In a plain browser it is not there.

"What's new" on the notice opens the GitHub release of the version that waits, and the one in
Settings › About the release of the version that runs. A copy run from the code may be of no release,
so there it opens the list of all releases. The address is in `whatsNewUrl` (`apps/web/src/lib/links.ts`).

`KINEMATE_UPDATE_FEED` points the app at another folder of releases, such as a local web server. The
update check uses it.

## Releases

1. Raise `version` in `apps/desktop/package.json`. When its first or second number changes, add its news to
   `apps/desktop/whats-new.json`. Merge it.
2. Tag that commit `v<version>`, such as `v0.2.0`, and push the tag.
3. The workflow checks that the tag matches the version and that the version has news, builds both
   installers, and puts them with their update files (`latest.yml`, `latest-mac.yml`) in a draft release.
4. Write what changed, and publish the draft. Apps already installed find it within 4 hours.

An app updates only from a published release, never from a draft.
