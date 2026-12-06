# Kinemate

Kinemate turns a STEP file into an animated 3D machine model.
An AI agent proposes what moves, and an engineer checks it.

## Repository layout

`apps/` holds programs that run on their own, in any language. `packages/` holds
libraries that apps import.

- `apps/web/`: Next.js app (screens and local helper)
- `apps/worker/`: Python geometry worker (`kinemate-worker`), started by the web app
- `apps/toolbox/`: Python MCP tool box (`kinemate-toolbox`), started by Claude Code
- `packages/design/`: design system (`@kinemate/design`) with brand tokens, the logo and
  its motion
- `packages/test-machines/`: Python generator for test machines
  (`kinemate-test-machines`). Builds STEP files and their truth files from code, for
  public tests
- `packages/`: other shared libraries (viewer, schema), coming soon
- `private/`: local-only notes and test files. Gitignored. Never commit it, and never
  copy its contents into tracked files.

## Package manager

pnpm only. The version is pinned in the root `package.json`. Never use npm or yarn, and
never create `package-lock.json` or `yarn.lock`.

Run commands from the repo root:

- `pnpm install`: install everything
- `pnpm dev`: start the web app
- `pnpm lint`: lint every package, then run the copy checker (`jscpd`, set in
  `.jscpd.json`). It fails when the same block of code appears twice. Move shared code
  into one function instead.
- `pnpm build`: build every package
- `pnpm test`: unit tests (Vitest). Test files sit next to their code as `*.test.ts`
  inside a `src/` folder.
- `pnpm e2e`: browser tests (Playwright, in `apps/web/e2e`). Locally it builds the app
  first. Run `pnpm --filter web exec playwright install chromium` once before the first run.
- `pnpm e2e:local`: browser tests tagged `@local`, which need things only your Mac has,
  such as a real STEP file or a signed-in Claude Code. CI never runs them.
- `pnpm --filter web add <package>`: add a dependency to the web app

## Python

uv only. Never use pip, venv or requirements.txt directly. The root `pyproject.toml` is a
uv workspace with `apps/worker`, `apps/toolbox` and `packages/test-machines` as members.
They share one `uv.lock` and one `.venv`. Python is pinned to 3.12 in `.python-version`,
because cadquery-ocp needs it. Each member uses the src layout:
`<folder>/src/kinemate_<name>/`.

Run commands from the repo root:

- `uv sync`: install everything
- `uv run kinemate-worker` / `uv run kinemate-toolbox`: run a program
- `uv add --package kinemate-worker <package>`: add a dependency to one member
- `uv run --project <repo> kinemate-toolbox`: how an MCP client starts the tool box from
  any folder
- `uv run ruff check`, `uv run ruff format` and `uv run pytest`: lint, format and test.
  Settings live once in the root `pyproject.toml`.
- After moving a member folder, delete `uv.lock` and run `uv sync`. An old lock file
  keeps the old paths, and `uv lock` fails on it.

## Automatic checks

`.github/workflows/ci.yml` runs on every push to `main` and every pull request, on
macOS and Windows: `pnpm install --frozen-lockfile`, `pnpm lint`, `pnpm build`,
`pnpm test`, `pnpm e2e`, `uv sync --locked`, `ruff check`, `ruff format --check`,
`pytest`, then both Python apps.
Run the same commands locally before pushing.

- Versions come from files: Node from `.node-version`, pnpm from `packageManager` in
  `package.json`, Python from `.python-version`.
- Commit lock file changes together with the `package.json` or `pyproject.toml` change.
  The checks fail on an out-of-date lock file.
- Actions use major tags (`@v7`). `astral-sh/setup-uv` publishes no major tags, so it uses
  an exact version.
- Dependabot (`.github/dependabot.yml`) opens monthly pull requests for actions, npm and
  uv packages. Merge them when the checks pass.

## Test machines

Customer STEP files never go in this repository, so public tests use machines built from
code. `uv run kinemate-make-test-machine conveyor` writes `test-conveyor.step` and
`test-conveyor.truth.json` to `.cache/test-machines/`. Never commit generated files: tests
build them on demand. The truth file is the answer key for what moves, which way and how
far. Check results against it instead of hard-coding numbers.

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
- The display font is Unbounded, in the `--font-display` slot (set in `layout.tsx`).
  Headings use it through `--font-heading`.
- Brand colours come from the `@kinemate/design` tokens, such as `bg-lime` or
  `var(--km-carbon)`. Never write a brand colour as a hex literal: a lint rule fails on
  hex colours in `apps/web/src`. `/brand` shows the logo, colours and motion kit.
- Screen code never touches the disk. A lint rule stops `apps/web/src` from importing
  `node:fs`. Disk work goes through `packages/workspace`.
- Lime never sits on white. The shadcn `--primary` is carbon in light mode and lime in
  dark mode.
- Logo motion is CSS in `@kinemate/design`, because it must run before hydration. Use
  Motion for all other UI animation.
- `@kinemate/design` generates its SVG files, its `theme.css` and
  `apps/web/src/app/icon.svg`. Never edit them by hand. Regenerate them with
  `pnpm --filter @kinemate/design assets`.

## Branches and pull requests

- Small changes (fixes, docs, config) go straight to `main`.
- Big features get their own branch and a pull request:
  - Branch from an up-to-date `main`, named `<type>/<short-name>`, for example
    `feat/step-import` or `fix/lock-timeout`.
  - Write the PR title in commit-message format. It becomes the commit message when the
    PR is squash-merged.
  - The PR description has the sections Why, What changed, How it was tested and Notes,
    with screenshots for UI changes. Write each paragraph and bullet on one line:
    GitHub shows every line break in PR text, so never hard-wrap it.
  - Merge only when the automatic checks pass. Use squash merge, then delete the branch.
  - The squash commit: the PR title plus ` (#<number>)` as the subject, and a short body
    that says why the change was made, following the commit message rules below. Replace
    GitHub's default list of commit subjects. Write the body to a file and merge with
    `gh pr merge <n> --squash --subject "<subject>" --body-file <file> --delete-branch`.

## Commit messages

Use [Conventional Commits](https://www.conventionalcommits.org/): `type(scope): subject`.

- **Types:** `feat`, `fix`, `docs`, `refactor`, `test`, `perf`, `chore`, `ci`.
- **Scope (optional):** the area the change touches: `web`, `design`, `viewer`,
  `schema`, `worker`, `toolbox`, `test-machines`, `ci` or `deps`. Leave it out when a
  change spans the whole repo or several areas.
- **Subject:** imperative and lowercase ("add", not "added" or "Adds"), no full stop,
  72 characters at most.
- **Breaking change:** add `!` after the type or scope, for example `feat(schema)!: ...`.
- **Body (optional):** add one after a blank line when the reason isn't obvious from the
  subject. Explain why, not how. Wrap lines at 72 characters, as git, Linux, React,
  Next.js and uv do: `git log` shows lines exactly as written.
- **Co-author:** when an AI agent wrote part of the change, end the message with a blank
  line and a trailer such as `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
  It must be the last paragraph, or GitHub won't show the co-author.
- No emoji.

Examples:

```
feat(web): add STEP import screen
fix(worker): release builder lock after crash
chore: set up pnpm monorepo with Next.js 16 web app
```
