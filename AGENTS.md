# Kinemate

Kinemate turns a STEP file from any CAD program into an animated 3D machine model.
An AI agent proposes what moves, and an engineer checks it.

## Repository layout

- `apps/web/`: Next.js app (screens and local helper)
- `packages/`: shared packages (viewer, schema), coming soon
- `worker/`: Python geometry worker, coming soon
- `toolbox/`: Python MCP tool box, coming soon
- `private/`: local-only notes and test files. Gitignored. Never commit it, and never
  copy its contents into tracked files.

## Package manager

pnpm only. The version is pinned in the root `package.json`. Never use npm or yarn, and
never create `package-lock.json` or `yarn.lock`.

Run commands from the repo root:

- `pnpm install`: install everything
- `pnpm dev`: start the web app
- `pnpm lint`: lint every package
- `pnpm build`: build every package
- `pnpm --filter web add <package>`: add a dependency to the web app

## Conventions

- TypeScript everywhere. Next.js App Router lives in `apps/web/src/app`.
- The `@/` import alias works only inside `apps/web`. Shared packages are imported by name.
- Next.js is version 16. Read `apps/web/AGENTS.md` before writing Next.js code.
- Code must run on macOS and Windows. Use `path.join`, and avoid shell-specific scripts.
- Licence: Apache 2.0.

## UI

- shadcn/ui on Base UI (`style: base-nova`), Neutral base colour, Lucide icons, and
  Motion (`motion/react`) for animation.
- Add shadcn components only when a screen needs them:
  `pnpm dlx shadcn@latest add <name>`, run inside `apps/web`. Never add them all.
- The main font goes in the `--font-sans` slot (Geist, set in `layout.tsx`). Components
  use the slot, not a font name.

## Branches and pull requests

- Small changes (fixes, docs, config) go straight to `main`.
- Big features get their own branch and a pull request:
  - Branch from an up-to-date `main`, named `<type>/<short-name>`, for example
    `feat/step-import` or `fix/lock-timeout`.
  - Write the PR title in commit-message format. It becomes the commit message when the
    PR is squash-merged.
  - The PR description says what changed, why, and how it was tested, with
    screenshots for UI changes.
  - Merge only when the automatic checks pass. Use squash merge, then delete the branch.

## Commit messages

Use [Conventional Commits](https://www.conventionalcommits.org/): `type(scope): subject`.

- **Types:** `feat`, `fix`, `docs`, `refactor`, `test`, `perf`, `chore`, `ci`.
- **Scope (optional):** the area the change touches: `web`, `viewer`, `schema`,
  `worker`, `toolbox`, `ci` or `deps`. Leave it out when a change spans the whole
  repo or several areas.
- **Subject:** imperative and lowercase ("add", not "added" or "Adds"), no full stop,
  72 characters at most.
- **Breaking change:** add `!` after the type or scope, for example `feat(schema)!: ...`.
- **Body (optional):** add one after a blank line when the reason isn't obvious from the
  subject. Explain why, not how. Wrap lines at 72 characters.
- No emoji.

Examples:

```
feat(web): add STEP import screen
fix(worker): release builder lock after crash
chore: set up pnpm monorepo with Next.js 16 web app
```
