# Builder lock

Only one person may change a module at a time. Kinemate has no server, so the lock is a set of
files in the module folder, which everyone reaches through a shared drive. This page explains how
those files work. To try it by hand, see [Manual testing](manual-testing.md).

The code lives in `packages/workspace/src/lock/`. Timings come from `LOCK_TIMING` in `lock.ts`.

## The files

```
<workspace>/modules/<module>/
  lock.json                    who is building
  lock-beats/
    <token>.json               the builder's heartbeat
    <token>.ending.<n>         a claim, only while a lock is ending
```

- **`lock.json`** names the builder (user and computer), when they started, and a `token`. The
  token is a new random id each time someone starts building. The file is written once and never
  changed.
- **`lock-beats/<token>.json`** is the heartbeat: `{ "format": 1, "beat": 42 }`. It has a counter
  and nothing else. Each lock has its own heartbeat file, named after its token.
- **`<token>.ending.<n>`** is a claim. Stopping and taking over both create one first, so only one
  person can end a lock.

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
   half-written file.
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

The old builder's next write fails with `LockLostError`, because every write first checks that
`lock.json` still holds its token (`assertStillMine`).

## After a crash

A crash can leave files behind. The same rule applies to all of them: anything that stays the
same for 2 minutes counts as gone.

- **A claim left by a crashed app.** Others treat a claim as part of what they watch. Once it has
  stood still for 2 minutes and the heartbeat is quiet, the next app uses the next claim number.
- **An empty or broken `lock.json`.** It counts as a lock held by an unknown person. The screen
  shows "Building: unknown" with the same countdown and **Take over**. Every broken `lock.json`
  looks the same inside, so others tell one from the next by when the file last changed.

`pnpm test:race` checks all of this with real processes on a real disk. CI also runs it on a
Windows network share.
