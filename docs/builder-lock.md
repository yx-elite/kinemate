# Builder lock

Only one person may change a module at a time. Kinemate has no server, so the lock is a set of
files in the module folder, which everyone reaches through a shared drive. This page explains how
those files work. To try it by hand, see [Manual testing](manual-testing.md).

The code lives in `packages/workspace/src/lock/`. Timings come from `LOCK_TIMING` in `lock.ts`.
The helper that runs one person's app keeps its locks in `apps/web/src/server/builders.ts`.

## What each person sees

Each app judges the lock for its own person. It shows one of these on the module page:

| Chip | When | What you can do |
|---|---|---|
| Nobody is building | There is no `lock.json`. | **Start building** |
| Building: you | Your app holds the lock, in this window. | Change the module. **Stop building** |
| Building: you, in another window | Your app holds the lock, in another browser window. | **Build in this window** |
| Building: you, checking | The lock names you on this computer, but your app doesn't hold it. Your app waits one beat (20 s) to make sure no other Kinemate of yours still builds. | **Resume building** when the countdown ends |
| Building: you, stopped | Nothing beat during that wait. Your last session ended without letting go, such as in a crash. | **Resume building** |
| Building: *name* | Someone else builds, and their heartbeat moves. | Look only |
| Building: *name*, with a countdown | Their heartbeat stopped moving. | **Take over** when the countdown ends |
| Building: unknown | `lock.json` is broken, so nobody can tell who builds. | **Take over** when the countdown ends |

Only one app can hold a lock. Every way to get one (start, resume, take over) goes through a file
that only one app can create, so two people never both build.

The person who adds a module builds it at once, in the window they added it from, so they can
import its STEP file straight away. If that first lock can't be taken, the module is still made
and its page shows **Start building**.

While someone else builds, every other open page of the module follows their changes, with no
reload. Every 3 seconds it asks its app when the module last changed
(`GET .../modules/<id>/changed`, the newest time of its look, motion, placement, STEP file,
versions and history files), and once more when the lock changes hands. When that time moved, the
page reads the module again: the look, the placement, the motion, the fastener answers, the
versions and the history. A look you only try on your own stays yours until **Reset** or until you
start building. Both bring back the builder's newest. The window that builds never asks.

A change always starts from what is saved. When building comes to a window, its page reads the module
again first, and opens for changes only once the new look is there: the window that built before may
have saved just before. The browser's Back and Forward read their page again too (`FreshOnBack` in
`apps/web/src/components/fresh-on-back.tsx`), so an old copy of a page never shows. Until the page is
there, the one you left stays. A change of the look or the placement that can't be saved goes back to
what is saved, with a message that says why.

### On the home page

Each workspace card shows the people building in it as round faces, up to three and then "+N".
Pointing at the faces lists each person with the module they build, and each row opens that
module. Someone whose heartbeat stopped is listed first, with a red name and dot: the same
"stopped" judgement the module page makes before it offers **Take over**.

The home page asks the helper every 3 seconds (`GET /api/workspaces`). The helper reads every
module's `lock.json` through the same watcher the module page uses, so both pages always agree. A
module whose lock can't be read, such as one a newer Kinemate wrote, is left out alone.

Each person can choose a display name and a picture, on the first-start page or in Settings →
Profile. Both are saved in your own `settings.json`, and copied into every file that names you,
such as `lock.json`. Only the choice is saved: a `seed` for the face and a `colour` from 0 to 7,
never an image. Each computer draws the face from that choice, so everyone sees the same face and
nothing is downloaded. A file without a name shows the user name, and one without a picture gets a
face drawn from the user name. A changed profile shows from your next **Start building**.

The drawing style is [DiceBear Notionists](https://www.dicebear.com/styles/notionists/) on two
neighbouring pastels; the code is in `apps/web/src/components/person-avatar.tsx`.

## How an app decides

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="diagrams/lock-decide.dark.svg">
  <img src="diagrams/lock-decide.light.svg" alt="A flowchart of how each app decides what to show for a module's lock, asking six questions in order: is there a lock.json, does your app hold it, can it be read, is it yours on this computer with no claim, did it beat in the last 20 seconds, and has it been quiet for 2 minutes">
</picture>

Every 3 seconds, each open module page asks its own app about the lock. The app reads the files
and asks these questions in order. The first answer that fits decides what the page shows. One look
comes before them all: when a newer Kinemate saved a file of the module, the page shows "Read-only" and
**Get update**, whoever holds the lock. See
[workspace-files.md](workspace-files.md#what-an-older-kinemate-does-with-a-higher-format).

1. **Is there a `lock.json`?** No: "Nobody is building". Anyone can **Start building**.
2. **Does your app hold it?** Yes: "Building: you". Only one browser window builds. Other windows
   of yours show "in another window" and can move building to themselves.
3. **Can `lock.json` be read?** No: someone holds it, but nobody can tell who. "Building:
   unknown", with a 2-minute countdown to **Take over**.
4. **Does it name you, on this computer, and has nobody claimed it?** Yes: it is left from your
   own app. The app watches it for 20 seconds ("you, checking").
   - If it beats in that time, another Kinemate of yours still runs. Go on to question 5.
   - If not, "you, stopped" with **Resume building**.
5. **Did its heartbeat change in the last 20 seconds?** Yes: "Building: *name*". Look only. A
   lock the app has only just found counts as beating, so a live builder is never shown as
   stopped by mistake.
6. **Has it been quiet for 2 minutes?** Quiet means neither its heartbeat nor its claims changed.
   No: a countdown to **Take over**. Yes: **Take over** turns on.

"Quiet" is always timed on your own computer's clock, from when your app first saw it quiet. The
other computer's clock never counts.

## Every situation

| What happens | The builder sees | Everyone else sees |
|---|---|---|
| Two people press **Start building** at the same moment | One gets "Building: you". The other is told who builds. | "Building: *winner*" |
| The builder selects **Stop building** | "Nobody is building" | "Nobody is building" within a few seconds |
| The builder closes the app | (app closed) | "Nobody is building" within a few seconds |
| The builder closes only the browser tab | Still building, in the app | "Building: *name*" |
| The builder's app crashes, or the computer loses power | (app gone) | "Building: *name*", then after 20 s a countdown, then **Take over** at 2 min |
| The computer sleeps, and wakes before 2 minutes | "Building: you" again | The countdown goes away when the heartbeat moves |
| The computer sleeps past 2 minutes, and someone took over | "Building: *new builder*". Any change it tries fails, so nothing is overwritten. | "Building: *new builder*" |
| The builder opens the app again after a crash | "you, checking" for 20 s, then **Resume building** | The countdown goes away once they resume |
| The builder resumes as someone else takes over | Exactly one of them builds. The other is told who. | "Building: *winner*" |
| The builder's network drive is slow, and one beat is late | "Building: you" | Still "Building: *name*". One late beat is not a stop. |
| The builder's network drive drops, and comes back before 2 minutes | "Building: you". A change made meanwhile is not saved, and says so. | At most a countdown, which goes away when the heartbeat moves |
| The builder's network drive stays away past 2 minutes, and someone took over | "Building: *new builder*" once the drive is back. Nothing was saved meanwhile. | "Building: *new builder*" |
| A file of a newer Kinemate lands while an older one builds, such as through a sync program | "Read-only" with **Get update**. A change on its way is not saved, and says so. | "Nobody is building" with a newer Kinemate, "Read-only" with an older one |
| A crash leaves `lock.json` empty | (app gone) | "Building: unknown", then **Take over** at 2 min |
| A crash leaves a claim behind, halfway through a takeover | (app gone) | A countdown again, and **Take over** 2 min after the claim stopped changing |

## The files

```
<workspace>/modules/<module>/
  lock.json                    who is building
  lock-beats/
    <token>.json               the builder's heartbeat
    <token>.ending.<n>         a claim, only while a lock is ending
```

- **`lock.json`** names the builder (user and computer, and their display `name` and `picture` if
  they chose them), when they started, and a `token`. Only the user and computer decide whether a
  lock is yours, so changing your name never loses your lock. The
  token is a new random id each time someone starts building. The file is written once and never
  changed.
- **`lock-beats/<token>.json`** is the heartbeat: `{ "format": 1, "beat": 42 }`. It has a counter
  and nothing else. Each lock has its own heartbeat file, named after its token.
- **`<token>.ending.<n>`** is a claim. Stopping and taking over both create one first, so only one
  person can end a lock.

Starting to build, taking over and stopping are also written down in the module's history
(`history/`, see [workspace-files.md](workspace-files.md)), with who did it, and for a take-over whose
lock it took. A crash writes nothing, so the take-over after it is the record.

## The heartbeat

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="diagrams/lock-sync.dark.svg">
  <img src="diagrams/lock-sync.light.svg" alt="Engineer A's app rewrites a heartbeat file every 10 seconds in the shared module folder, and Engineer B's app reads lock.json and that heartbeat every 3 seconds to see whether Engineer A is still building">
</picture>

The builder's app:

1. Creates `lock.json` on **Start building**. Creating it fails if the file already exists, so
   two people can never both start.
2. Every 10 seconds, checks that `lock.json` still holds its own token, then rewrites its
   heartbeat with the next number. It writes a temporary file and swaps it in, so nobody reads a
   half-written file. While its network drive is away it skips the beat (see
   [When the network drive drops](#when-the-network-drive-drops)).
3. On **Stop building**, removes `lock.json` and its heartbeat.
4. If `lock.json` holds another token, someone took over. The app stops beating and removes its
   old heartbeat file.

Every other app:

1. Every 3 seconds, reads `lock.json`, then the heartbeat file of that token.
2. Remembers the last `beat` value and when it last changed, timed on its own clock. A lock it
   sees for the first time counts as one that just beat.

## Why a counter, not a time

A time written by the builder's computer is only as good as that computer's clock. If the clock
is 5 minutes fast, a live builder could look gone. A counter avoids this. Others only ask whether
the number changed, and they time that on their own clock. A test checks that a clock 5 minutes
ahead never makes a live builder look stale.

`lock.json` and the heartbeat are separate files for two reasons:

- `lock.json` never changes after it is written, so "who is building" can never be half-written
  by a heartbeat.
- Each lock has its own heartbeat file, so an old, slow builder can never touch the heartbeat of
  the person who took over.

## Take over

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="diagrams/lock-takeover.dark.svg">
  <img src="diagrams/lock-takeover.light.svg" alt="A timeline: while Engineer A beats, Engineer B sees A building; when A's app stops, B still sees A for up to 20 seconds, then a countdown, and after 2 minutes of silence B takes over">
</picture>

| No change in the heartbeat for | Others see |
|---|---|
| Less than 20 s (two beats) | "Building: <name>". One late beat on a slow drive is not a stop. |
| 20 s or more | A countdown to when they may take over. |
| 2 minutes | **Take over** turns on. |

If the heartbeat moves again during the countdown, the builder is back and the countdown goes
away.

To take over, an app:

1. Creates the next claim, `<token>.ending.<n>`. Only one app can create each claim, so only one
   person wins.
2. Reads `lock.json` again. If it still holds the stale token, it swaps in a new `lock.json` in
   one rename. The new lock records who held it before (`takenOverFrom`).
3. Removes the old claims and the old heartbeat.

The old builder's next write fails with `LockLostError`, because every write checks that
`lock.json` still holds its token (`assertStillMine`). The check comes before anything is made, so
a module someone deleted meanwhile never comes back as an empty folder. A file is written beside the
old one first, and the lock is checked again right before the new one takes its place
(`writeAsBuilder` and `writeTextAsBuilder`), so an old builder whose computer stalled for minutes never saves over the new
builder's file. Only the instant of the rename itself is left open.

## When the network drive drops

While the builder's drive is away, their app can't find `lock.json`. That doesn't mean someone took
over. So an app that holds a lock asks one function how it stands, `lockStanding` in `lock.ts`. Every
save, the heartbeat, the page's read of the lock and the check during an AI run all use it:

| What the app finds | What it means | What the app does |
|---|---|---|
| `lock.json` with its own token | **Mine** | Goes on. |
| `lock.json` with another token, or one that can't be read | **Lost**: someone took over. | Stops building, with its jobs and Kinora's run, and saves nothing. |
| No `lock.json`, but the workspace's `modules/` folder is there | **Lost**: the lock ended, or someone deleted the module. | The same |
| No `lock.json` and no `modules/` folder | **Away**: nobody can tell who builds. | Skips this beat or check, and asks again. A save fails and says that the folder can't be reached. |

Away is never the end of a turn, however long it lasts, and never a reason to save. Once the drive is
back, `lock.json` tells whether someone took over meanwhile. If nobody did, the builder goes on with
the same lock.

**Stop building** needs the drive too, to free the lock, so it fails the same way. Stopping a job or
Kinora's run, and answering Kinora, write nothing into the module, so they still work.

A workspace that someone moved, renamed or deleted looks the same as one that is away. Kinemate saves
nothing there, and keeps asking until you close it.

## Closing the app, or a crash

**Closing the app** (Ctrl+C, quitting the desktop app, or the app is asked to quit) frees every lock it holds before it
ends. Others see "Nobody is building" within a few seconds, with no countdown. The app waits up to
3 seconds for this, such as on a slow network drive.

Closing the browser tab doesn't close the app. You keep building until you select **Stop
building** or close the app.

**A crash** (the app is killed, the computer loses power or sleeps) frees nothing. `lock.json`
stays, and the heartbeat stops. Others see the countdown and may take over after 2 minutes.

## Deleting

Deleting or renaming a module is a quick change that any window of yours can make, while nobody
else may be building it. When this app builds the module, it uses that lock: for a delete it first
stops the module's jobs and heartbeat. When nobody builds it, the app takes the lock just for the
change, as it would to start building, and a rename frees it again. A delete checks the lock is
still yours and then deletes the folder with the lock in it.

Deleting a workspace touches every module, so the app first reads every module's lock. It refuses
while someone else builds one, while a lock that can't be read hasn't stood still for 2 minutes,
or while another Kinemate of yours may hold one. Modules you build in this app stop building
first, and then every lock is read again, so someone who started building while those stopped is
seen too. Someone could still start building in the moment between that last check and the delete;
their next heartbeat then fails, as after any folder that disappears.

## Coming back after a crash

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="diagrams/lock-resume.dark.svg">
  <img src="diagrams/lock-resume.light.svg" alt="A timeline: Engineer A's app crashes while building and Engineer B starts a countdown; Engineer A opens the app again, checks for 20 seconds and resumes, so Engineer B's countdown goes away">
</picture>

When you open the app again after a crash, the lock still names you. Each computer runs one
Kinemate, so a lock with your name and your computer that your app doesn't hold can only be left
from your own last session. You don't wait the 2 minutes others do:

1. Your app shows "Building: you, checking" for 20 seconds, two beats. If another Kinemate of yours
   still builds, its heartbeat moves in that time, and you see it building like anyone else.
2. If nothing beats, your app shows "Building: you, stopped" and **Resume building**.
3. **Resume building** takes the lock back at once, in the same way as a takeover: it creates
   claim 0 on the old lock, then swaps in a new `lock.json`. The new lock records you in
   `takenOverFrom`.
4. Everyone else sees a new token. Their countdown goes away, and they see you building again.

If someone else presses **Take over** at the same moment, both try to create claim 0. Only one
can, so exactly one of you builds. The other is told who builds.

Resume is not offered when:

- **Someone has already claimed the lock**, so a takeover is under way. You wait like anyone else.
- **The heartbeat moves.** Then another Kinemate of yours is running, such as a second copy on the
  same computer. It is shown as "Building: *your name*", like anyone else's lock.
- **The lock names you on another computer.** That Kinemate may still run, so the normal
  countdown applies.

## After a crash in the middle of a step

A crash can leave files behind. The same rule applies to all of them: anything that stays the
same for 2 minutes counts as gone.

- **A claim left by a crashed app.** Others treat a claim as part of what they watch. Once it has
  stood still for 2 minutes and the heartbeat is quiet, the next app uses the next claim number.
- **An empty or broken `lock.json`.** It counts as a lock held by an unknown person. The screen
  shows "Building: unknown" with the same countdown and **Take over**. Every broken `lock.json`
  looks the same inside, so others tell one from the next by when the file last changed. An app that
  makes `lock.json` and can't fill it, such as on a full disk, deletes it again, so the module stays free.
- **An empty or broken heartbeat.** It counts as no heartbeat. The screen still shows who builds, and
  others may take over once it has stood still for 2 minutes. A heartbeat of a newer Kinemate is not
  broken: that builder may be at work, so nobody can take over with an older one.
- **A STEP import that was cancelled or crashed.** An import makes the whole revision, the STEP
  file and `revision.json`, in a temporary folder, `source/.importing-<id>/`, and renames it to
  `source/revNN/` as its last step. A cancel or a failure only ever deletes that folder, never a
  revision, not even one a teammate imported after a takeover. Only the builder imports, so
  when you start building, nobody else can be importing: the app deletes these leftovers then.
- **A version save that crashed.** A save makes the whole version in a temporary folder,
  `versions/.saving-<id>/`, and renames it to `versions/vNNN/` as its last step. A crash leaves only
  the temporary folder. Only the builder saves, so the app deletes these leftovers when you start
  building too, and any `vNNN/` folder without `version.json` from older Kinemates. A
  deleted version is different: deleting renames its `version.json` to `deleted.json` in one step,
  and the folder stays, so its number is never used again. Cleanup leaves it alone.
- **A proposal save that crashed.** Kinora's proposal is made and moved into place the same way, in
  `proposals/.saving-<id>/` and then `proposals/pNNN/`. The lock is checked right before the move, so
  a builder whose computer slept through a takeover never saves over the new builder's proposal.
- **A restore or an update that crashed.** The new motion, look, placement and STEP file are first
  written together, in `current.json`, so everyone sees all of them or none. When you start
  building, the app puts them into their own files if a crash or a takeover left that undone, and so does
  the start of a Kinora run. See "Versions and restore" in [workspace-files.md](workspace-files.md).
- **An import that ends during a restore or an update.** The upload runs beside your other changes, so a
  long one holds up nothing. What it changes at its end waits in the module's queue, as every change does.
- **An import while someone takes over.** The import checks the lock right before it moves its
  folder into place, like every write. It fails with `LockLostError` and saves nothing.

Two saves or imports at the same moment always get different numbers, such as `v001` and `v002`:
making a folder is all or nothing, and so is renaming a folder onto a name nobody uses, so only one
of them can take each number. The other takes the next.

`pnpm test:race` checks all of this with real processes on a real disk. CI also runs it on a
Windows network share. To try each case by hand, including a crash and a resume, see
[Manual testing](manual-testing.md).
