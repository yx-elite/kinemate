# Contributing to Kinemate

Thank you for helping. Kinemate turns a STEP file into an animated 3D machine model. This guide shows how to set up the project, make a change and open a pull request.

[`AGENTS.md`](/AGENTS.md) in the repo root holds the full project rules. Read it before a bigger change.

## Local setup

You need:

- Node 26. The exact version is in `.node-version`.
- pnpm. Install it from <https://pnpm.io/installation>. The exact version is pinned in `package.json`.
- uv, for the Python parts. Install it from <https://docs.astral.sh/uv/>. It installs Python 3.12 for you.

Then, from the repo root:

```
pnpm install
uv sync
pnpm dev
```

The app opens at <http://127.0.0.1:3000>.

Use pnpm only, never npm or yarn. Use uv only, never pip.

## What is in this repository

`apps/` holds programs that run on their own. `packages/` holds libraries that apps import.

| Folder | What it is |
| --- | --- |
| [`apps/web`](/apps/web) | The screens (Next.js) and the local helper that does the disk and AI work |
| [`apps/site`](/apps/site) | The website, kinemate3d.com (Next.js) |
| [`apps/desktop`](/apps/desktop) | The desktop app: a window around the web app, with its own Python |
| [`apps/worker`](/apps/worker) | Python geometry worker, on OpenCascade: reads a STEP file and makes the 3D files |
| [`apps/toolbox`](/apps/toolbox) | Python MCP tool box: how Kinora looks at a machine |
| [`packages/schema`](/packages/schema) | The shape of every saved file and helper answer, checked with Zod |
| [`packages/workspace`](/packages/workspace) | Everything that reads or writes Kinemate files, with the builder lock |
| [`packages/ai`](/packages/ai) | The AI providers, their setup checks, and keys in the keychain |
| [`packages/geometry`](/packages/geometry) | Runs geometry jobs in the worker and keeps their results |
| [`packages/viewer`](/packages/viewer) | The 3D view in the browser, with three.js |
| [`packages/share`](/packages/share) | Writes a machine as one offline HTML file |
| [`packages/library`](/packages/library) | The sample machines you can download |
| [`packages/speech`](/packages/speech) | Voice input: speech models on this computer, or a cloud service |
| [`packages/programs`](/packages/programs) | Starts and stops other programs |
| [`packages/words`](/packages/words) | Every text on screen, in English and Chinese |
| [`packages/design`](/packages/design) | Design system: brand tokens, the logo and its motion |
| [`packages/test-machines`](/packages/test-machines) | Machines built from code, with answer keys, for public tests |

## Branches

- Branch from an up-to-date `main`.
- Name the branch `<type>/<short-name>`, for example `feat/step-import` or `fix/lock-timeout`.
- Keep a branch to one topic.

## Code guidelines

- TypeScript for the web app and the packages. Python for the worker and the tool box.
- Code must run on macOS and Windows. Use `path.join`, and avoid shell-only scripts.
- Never commit confidential files. That means customer or company STEP files, anything under an NDA or another legal agreement, and files with private data. Tests build their own test machines from code, so no real file is ever needed.
- Never commit generated files.
- Pages in the browser never read or write files and never start other programs. That work belongs to the helper (the route handlers and `apps/web/src/server`) and the shared packages.
- Follow the UI rules in [`AGENTS.md`](/AGENTS.md#ui): the design tokens, the recipes and the motion rules.
- Write a test for every bug fix. It should fail before the fix and pass after it.
- Test files sit next to their code as `*.test.ts`.

## Checks before opening a pull request

Run these from the repo root. The automatic checks run the same commands on macOS and Windows.

```
pnpm lint
pnpm build
pnpm test
pnpm test:race
uv run ruff check
uv run ruff format --check
uv run pytest
pnpm e2e
```

Before the first `pnpm e2e`, run `pnpm --filter web exec playwright install chromium` once.

While you build, `pnpm test:changed` and `pnpm e2e:changed` run only the tests your changes can touch. See [manual-testing.md](/docs/manual-testing.md#run-only-the-tests-your-change-can-touch).

Commit lock file changes together with the `package.json` or `pyproject.toml` change.

## Test machines

Tests and demos use machines built from code. This command writes a STEP file and its truth file, which says what moves, to `.cache/test-machines/`:

```
uv run kinemate-make-test-machine conveyor
```

The other machines are `cell`, `line` and `linkage`. Never commit the files it makes. See [the test machines' README](/packages/test-machines/README.md).

## Commit messages

Use [Conventional Commits](https://www.conventionalcommits.org/): `type(scope): subject`.

- Types: `feat`, `fix`, `docs`, `refactor`, `test`, `perf`, `chore`, `ci`.
- The scope is optional. It names the area the change touches, such as `web`, `worker` or `schema`.
- The subject is lowercase and imperative ("add", not "added"), with no full stop, 72 characters at most.
- The body is optional. Add one, after a blank line, only when the reason isn't clear from the subject. Say why, not how. Wrap lines at 72 characters.
- No emoji, and no AI lines such as `Co-Authored-By` or "Generated with".

Examples:

```
feat(web): add STEP import screen
fix(worker): release builder lock after crash
```

## Pull requests

- Write the title in commit-message format. It becomes the commit message when the pull request is squash-merged.
- Fill in the [pull request template](/.github/pull_request_template.md). GitHub adds it to every new pull request: Why, What changed, How it was tested and Notes.
- Add screenshots for UI changes, in light and dark.
- Write each paragraph on one line. GitHub shows every line break.
- Keep a pull request to one topic. Smaller ones are reviewed faster.
- A pull request is merged only when the automatic checks pass.

## AI disclosure

You may use AI tools. If one helped write your change, say so in the AI Disclosure part of the pull request: which tool, and for what. You are responsible for every line you send, so read and test it yourself.

## Getting help

- A bug or an idea: open a [GitHub issue](https://github.com/yx-elite/kinemate/issues).
- A question about a change you are making: open a draft pull request and ask there.

## Licence

Kinemate uses the [Apache 2.0 licence](/LICENSE). By sending a change, you agree that it is shared under that licence.
