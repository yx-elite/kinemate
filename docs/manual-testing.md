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
