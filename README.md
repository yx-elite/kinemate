<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="packages/design/assets/banner-dark.svg">
    <img alt="Kinemate" src="packages/design/assets/banner-light.svg" width="100%">
  </picture>
</p>

<h3 align="center">AI-assisted machine animation for STEP files.</h3>

<p align="center">
  An agent proposes how each part moves, an engineer approves it,<br>
  and the model plays in any web browser.
</p>

<p align="center">
  <a href="https://github.com/yx-elite/kinemate/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/yx-elite/kinemate/actions/workflows/ci.yml/badge.svg"></a>
  <a href="https://github.com/yx-elite/kinemate/stargazers"><img alt="GitHub stars" src="https://img.shields.io/github/stars/yx-elite/kinemate?style=flat"></a>
  <a href="LICENSE"><img alt="Licence: Apache 2.0" src="https://img.shields.io/badge/licence-Apache_2.0-blue"></a>
</p>

<br>

> [!NOTE]
> Kinemate is in early development. Nothing here is ready for production use yet.

## Progress

- [x] App frame, Settings and light and dark themes
- [x] Workspaces and modules, shared through a team drive
- [x] One builder at a time: each module has its own lock, with take over after a crash
- [x] STEP import: each file is kept as a revision (rev01, rev02 and so on), and the same file is never saved twice
- [x] Saved versions: a fixed point you can go back to (v001, v002 and so on), made from a STEP revision
- [x] Parts tree: within seconds of an import, the Model page shows every part of the STEP file, with copies grouped
- [x] 3D model: once a STEP file is processed, the Model page shows the machine itself, which you can turn and zoom
- [ ] AI motion proposals

## How it works

1. **Import.** Load a STEP assembly from any design program. Kinemate reads its parts, names, placements and colours.
2. **Propose.** An AI agent studies the assembly and proposes what moves: which parts, about which axis, and how far.
3. **Approve.** An engineer checks each proposal and accepts, edits or rejects it. Nothing animates without a person's approval.
4. **Play.** The approved model plays as a 3D animation in any web browser, with nothing to install.

## Repository

`apps/` holds programs that run on their own. `packages/` holds libraries the apps import.

| Folder | What it is |
| --- | --- |
| [`apps/web`](apps/web) | Next.js web app: the screens, and the local helper that queues geometry jobs and runs them, one heavy job at a time |
| [`apps/worker`](apps/worker) | Python geometry worker, built on OpenCascade: reads the parts tree and every part of a STEP file, writes the raw 3D file, and finds a module inside a line |
| [`apps/toolbox`](apps/toolbox) | Python MCP server that lets an AI agent explore a machine model |
| [`packages/schema`](packages/schema) | The shape of every file Kinemate saves and every worker message, checked with Zod, with JSON Schema copies for Python |
| [`packages/workspace`](packages/workspace) | Everything that reads or writes Kinemate files on disk, including the builder lock |
| [`packages/ai`](packages/ai) | Finds your Claude Code, checks it can answer, and keeps an API key in the keychain |
| [`packages/geometry`](packages/geometry) | Runs one geometry job in the worker, packs the 3D files, and saves the results in the workspace cache |
| [`packages/programs`](packages/programs) | Starts other programs, reads their output line by line, and stops them with all their children |
| [`packages/viewer`](packages/viewer) | The 3D view in the browser. For now a plain preview you can turn and zoom |
| [`packages/design`](packages/design) | Design system: brand tokens, the logo and its motion |
| [`packages/test-machines`](packages/test-machines) | Machines built from code, with answer keys, for public tests |

## Getting started

You need [Node.js](https://nodejs.org) 26, [pnpm](https://pnpm.io) and [uv](https://docs.astral.sh/uv/). The exact versions are pinned in `.node-version`, `package.json` and `.python-version`, and uv installs the right Python for you.

```sh
git clone https://github.com/yx-elite/kinemate.git
cd kinemate
pnpm install
uv sync
pnpm dev
```

Then open <http://127.0.0.1:3000>.

## Development

These are the same checks that CI runs on macOS and Windows:

```sh
pnpm lint
pnpm build
pnpm test        # unit tests
pnpm test:race   # lock stress test with real processes
pnpm e2e         # browser tests
uv run ruff check
uv run ruff format --check
uv run pytest
```

Before the first `pnpm e2e`, install the test browser once with `pnpm --filter web exec playwright install chromium`.

To build a test machine and its answer key:

```sh
uv run kinemate-make-test-machine conveyor
uv run kinemate-make-test-machine cell
```

The STEP file and its truth file are written to `.cache/test-machines/`. The cell is a small
pick-and-place machine, for testing on something that is not a conveyor.

The web app starts the geometry worker itself, one program per job. To run a job by hand, see
[Geometry worker](docs/worker.md).

## AI provider

Kinemate has no AI account of its own. It uses your own Claude Code, with your own sign-in, or your own Anthropic API key, kept in the computer's keychain. Before any chat, it runs three checks: is Claude Code installed, are you signed in (or does the key work), and does a tiny sealed test question get an answer. The test question can't see your files, tools or settings, and leaves nothing in your Claude Code history. Kinemate never saves your email or your login: the AI menu only shows which account you are signed in with. On first start, a welcome page asks which way you want and shows the checks as ticks. After that, the AI button shows whether the AI works, and Settings → AI settings lets you change it. See [AI provider](docs/ai-provider.md).

## Documentation

- [AI provider](docs/ai-provider.md): the checks for Claude Code and API keys, exactly what Kinemate runs on your computer, and what it never keeps.
- [Kinora in the loop](docs/kinora-in-the-loop.md): how Kinora works with you while it runs: where it stops to ask, how you review and undo what it does, and the chat's commands and skills, with diagrams.
- [AI runs](docs/ai-runs.md): for contributors, how Kinemate starts your Claude Code for a run, the tool box and its tools, turns, the chat, and real runs with the score.
- [Motion](docs/motion.md): what `motion.json` holds, accepting a proposal, approving steps, the timeline, and how Kinora's changes reach your cycle.
- [Voice](docs/voice.md): talking to Kinora instead of typing, the speech models on this computer, and the cloud services.
- [Builder lock](docs/builder-lock.md): how one person builds a module at a time, and how take over works after a crash.
- [Workspace files](docs/workspace-files.md): what is inside a workspace folder, where your settings live, and what teammates can see about you.
- [Geometry](docs/geometry.md): what Kinemate does with a STEP file after the import, how long it takes, and where the results are kept.
- [File formats](docs/formats.md): every file Kinemate makes from a STEP file, how one becomes the next, and what glTF and GLB are.
- [Geometry worker](docs/worker.md): for contributors, how the web app runs the Python worker, the messages they send each other, and how to add a step.
- [3D view](docs/viewer.md): how the 3D view draws a machine, how fast it is, and how to measure that again.
- [Manual testing](docs/manual-testing.md): checks to run by hand, such as two people on one computer with `pnpm two-people`.
- [Slow tests](docs/slow-tests.md): every try at fixing a browser test that is slow only on CI, also the ones that failed.

## Licence

Kinemate is licensed under the [Apache License 2.0](LICENSE). See [NOTICE](NOTICE) for third-party attributions.

If Kinemate helps you, a ⭐ on [GitHub](https://github.com/yx-elite/kinemate) helps others find it.
