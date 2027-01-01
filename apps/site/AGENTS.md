<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

## The site's shared parts

Read `docs/site.md` first. What two sections need is in `src/shared/`, and a section only says what is its own:

- `glass/`: the class `glass`, for every pane. Set `--veil`, `--rim`, `--bend`, `--soft` and the corner. Never write a second one.
- `drift.ts`, `softly.ts`: what moves with the mouse, and numbers that follow others a little late.
- `mark/`, `dots/`: the mark that glides to the chosen button, and the dots with waves behind a key.
- `section/`: a section of one window (`CalmSection`), its big number (`BigNumber`) and a title that comes up (`comesUp`).
- `scroll/moves.ts` for what comes and goes at its own speed, `scroll/follow.ts` for what CSS can't say, and `moveDown` and `say` in `dom.ts`. Read "Smooth
  first" in `docs/site.md` before you write what moves.
- `heavy.ts`: when a film, a large picture or a drawing loads, gets ready, plays and goes. A section never decides that itself.
- `power.ts`: what this computer can do. Nothing bends, drifts or tilts on a weak one.
