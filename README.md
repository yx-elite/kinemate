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
  <a href="LICENSE"><img alt="Licence: Apache 2.0" src="https://img.shields.io/badge/licence-Apache_2.0-blue"></a>
</p>

<br>

> [!NOTE]
> Kinemate is in early development. The foundations are in place, and the STEP import, motion proposals and viewer are being built now. Nothing here is ready for production use yet.

## How it works

1. **Import.** Load a STEP assembly from any design program. Kinemate reads its parts, names, placements and colours.
2. **Propose.** An AI agent studies the assembly and proposes what moves: which parts, about which axis, and how far.
3. **Approve.** An engineer checks each proposal and accepts, edits or rejects it. Nothing animates without a person's approval.
4. **Play.** The approved model plays as a 3D animation in any web browser, with nothing to install.

## Repository

`apps/` holds programs that run on their own. `packages/` holds libraries the apps import.

| Folder | What it is |
| --- | --- |
| [`apps/web`](apps/web) | Next.js web app: the screens, and the local helper that runs the worker |
| [`apps/worker`](apps/worker) | Python geometry worker: STEP in, glTF out, built on OpenCascade |
| [`apps/toolbox`](apps/toolbox) | Python MCP server that lets an AI agent explore a machine model |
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

Then open <http://localhost:3000>.

## Development

These are the same checks that CI runs on macOS and Windows:

```sh
pnpm lint
pnpm build
uv run ruff check
uv run ruff format --check
uv run pytest
```

To build a test machine and its answer key:

```sh
uv run kinemate-make-test-machine conveyor
```

The STEP file and its truth file are written to `.cache/test-machines/`.

## Licence

Kinemate is licensed under the [Apache License 2.0](LICENSE).
