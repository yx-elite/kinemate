# Manual testing

Automatic checks (`pnpm test`, `pnpm test:race`, `pnpm e2e`) cover most of Kinemate. Some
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
- Press Ctrl+C to stop both. Delete `.cache/manual-test` to start again from nothing.

Run `pnpm build` again after every code change. `pnpm two-people` runs the last build.

To stop one person as if their computer crashed, end their process by its port:

| Person | macOS | Windows (PowerShell) |
|---|---|---|
| Engineer A | `kill -9 $(lsof -tiTCP:3301 -sTCP:LISTEN)` | `Stop-Process -Force -Id (Get-NetTCPConnection -LocalPort 3301 -State Listen).OwningProcess` |
| Engineer B | `kill -9 $(lsof -tiTCP:3302 -sTCP:LISTEN)` | `Stop-Process -Force -Id (Get-NetTCPConnection -LocalPort 3302 -State Listen).OwningProcess` |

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

### Take over after a crash

1. With Engineer A building Infeed, end Engineer A's process (see the table above).
2. As Engineer B, watch Infeed. A countdown starts. After about 2 minutes, **Take over** turns on.
3. Select **Take over**. Engineer B's chip says "Building: you".
4. In the module folder, `lock.json` records Engineer B as the builder, taken over from Engineer A.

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

1. Engineer B builds Infeed. End Engineer B's process.
2. In `lock-beats/`, find Engineer B's heartbeat file, `<token>.json`. Make an empty file next to it
   named `<token>.ending.0`.
3. As Engineer A, open Infeed. **Take over** turns on after about 2 minutes and works. Afterwards,
   the `.ending` file is gone.

**A broken lock file:**

1. Someone builds Infeed. End their process.
2. Empty `lock.json`: on macOS run `: > lock.json`, on Windows run
   `Clear-Content lock.json`.
3. As the other person, open Infeed. The chip says "Building: unknown" with a countdown.
   **Take over** works after about 2 minutes.
