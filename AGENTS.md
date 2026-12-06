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
