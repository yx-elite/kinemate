<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/images/hero-dark.png">
    <img alt="Kinemate: your STEP file, in motion. The app shows a palletizing cell with a robot that carries a carton, half in light mode and half in dark mode. Under it is a timeline of the steps, and beside it the card of one approved step" src="docs/images/hero-light.png" width="100%">
  </picture>
</p>

<p align="center">
  Kinemate is a desktop app that turns a 3D drawing of a machine into one that runs.<br>
  An AI agent does the first draft, and an engineer has the last word.
</p>

<p align="center">
  <a href="https://github.com/yx-elite/kinemate/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/yx-elite/kinemate/actions/workflows/ci.yml/badge.svg"></a>
  <img alt="Runs on macOS and Windows" src="https://img.shields.io/badge/runs_on-macOS_%7C_Windows-52525b">
  <a href="LICENSE"><img alt="Licence: Apache 2.0" src="https://img.shields.io/badge/licence-Apache_2.0-52525b"></a>
</p>

<p align="center">
  <b><a href="#download">Download</a></b> ·
  <a href="#run-it-from-source">Run it from source</a> ·
  <a href="#ai-providers">AI providers</a> ·
  <a href="#docs">Docs</a>
</p>

## How it works

1. **Import.** Save your machine as a STEP file from any design program and open it in Kinemate.
2. **Get a draft.** Ask Kinora, the AI agent, to find what moves. It proposes the belts, the moving groups, how far each one goes, and a first cycle.
3. **Approve.** Check it step by step, and change a time, a stroke or a speed where the draft is wrong.
4. **Play.** The whole cycle runs in 3D. Slow it down, or go through it one step at a time.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/images/kinora-draft-dark.png">
    <img alt="The chat lists the 73 moving groups Kinora found in a palletizing cell, each with how far it moves. Robot J2 lower arm, 120°, is chosen, and that arm and all it carries are lit in the 3D view" src="docs/images/kinora-draft-light.png" width="404">
  </picture>
  &nbsp;&nbsp;
  <picture>
    <source media="(prefers-reduced-motion: reduce) and (prefers-color-scheme: dark)" srcset="docs/images/palletizing-still-dark.webp">
    <source media="(prefers-reduced-motion: reduce)" srcset="docs/images/palletizing-still-light.webp">
    <source media="(prefers-color-scheme: dark)" srcset="docs/images/palletizing-loop-dark.webp">
    <img alt="A robot takes a carton from a conveyor, turns, and places it on a pallet, while the timeline below moves on" src="docs/images/palletizing-loop-light.webp" width="404">
  </picture>
  <br><sub>Kinora's draft: click a group and its parts light up. Then the cycle, running in 3D.</sub>
</p>

## What you get

- **A motion timeline** with one bar for each step, and lines that show which step waits for which.
- **Kinora beside the 3D view.** Type or talk. It asks when it is not sure. Rewind the machine to any message you sent.
- **Looks:** backgrounds, light and materials, from a plain grid to a factory hall.
- **Showcase tours:** the camera goes from shot to shot while the machine runs. Keep several, such as a long film and a short clip.
- **Sharing:** save the machine as one HTML file that plays offline in a browser, or as a video.
- **Versions** you can go back to.
- **Design changes:** import a newer STEP file, compare it with the old one in 3D, and keep your motion.
- **Teamwork on a shared drive,** with no server. One person builds a module at a time, and the others follow along.

## Download

> [!NOTE]
> **The first release is on its way. There is nothing to download yet.**
> Until then, [run Kinemate from source](#run-it-from-source). To hear about the release, press **Watch** on this page, then **Custom** and **Releases**.

The desktop app will come for:

| System | Computer |
| --- | --- |
| macOS | A Mac with an Apple chip |
| Windows | A PC with a 64-bit Intel or AMD chip (x64) |

It needs no Node, Python or terminal. See [Desktop app](docs/desktop.md).

<!--
AFTER THE FIRST RELEASE: replace everything in this section above with the text below.

| System | Download | First start |
| --- | --- | --- |
| macOS, Apple chip | [Kinemate for Mac (.dmg)](https://github.com/yx-elite/kinemate/releases/latest) | Open the file and drag Kinemate into Applications. The app is signed and checked by Apple. |
| Windows, x64 | [Kinemate for Windows (.exe)](https://github.com/yx-elite/kinemate/releases/latest) | Run the installer. Windows shows "Windows protected your PC", because the app is not signed yet. Click **More info**, then **Run anyway**. |

The app needs no Node, Python or terminal. It looks for a new version when it starts and every 4 hours, and installs it when you quit. See [Desktop app](docs/desktop.md).
-->

## Run it from source

You need [Node.js](https://nodejs.org) 26, [pnpm](https://pnpm.io) and [uv](https://docs.astral.sh/uv/). uv installs the right Python for you.

```sh
git clone https://github.com/yx-elite/kinemate.git
cd kinemate
pnpm install
uv sync
pnpm dev
```

Then open <http://127.0.0.1:3000>. A welcome page takes you to your first machine in three short steps.

No STEP file at hand? Build a test machine:

```sh
uv run kinemate-make-test-machine conveyor
```

It writes `test-conveyor.step` to `.cache/test-machines/`.

## AI providers

Kinora runs on the AI you already have. Kinemate needs no account and adds no cost of its own.

| Provider | Connect with |
| --- | --- |
| <img alt="" src="docs/images/ai/claude-code.svg" width="18" height="18">&nbsp;&nbsp;<b>Claude&nbsp;Code</b> | Claude plan or Anthropic API key **(recommended)** |
| <picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/ai/codex-dark.svg"><img alt="" src="docs/images/ai/codex-light.svg" width="18" height="18"></picture>&nbsp;&nbsp;<b>Codex</b> | ChatGPT plan or OpenAI API key |
| <img alt="" src="docs/images/ai/antigravity.svg" width="18" height="18">&nbsp;&nbsp;<b>Antigravity</b> | Google sign-in or Gemini API key |
| <img alt="" src="docs/images/ai/gemini-cli.svg" width="18" height="18">&nbsp;&nbsp;<b>Gemini&nbsp;CLI</b> | Google sign-in or Gemini API key |
| <picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/ai/opencode-dark.svg"><img alt="" src="docs/images/ai/opencode-light.svg" width="18" height="18"></picture>&nbsp;&nbsp;<b>OpenCode</b> | Any model service you set up in it |
| <b>Custom&nbsp;provider</b> | **Coming soon:** any OpenAI-compatible service, with your own key |

Kinemate runs your own copy of the AI's program. API keys stay in the computer's keychain. See [AI providers](docs/ai-provider.md).

## What's next

Kinemate is still young, so expect rough edges. These are planned, and not built yet:

- **Share links,** so a customer opens the machine without getting a file.
- **A local MCP server,** so your own AI agent can inspect, animate and export a machine without opening the app.
- **Live I/O:** steps that wait for sensor signals, like on a real machine.
- **3D machine generation:** describe a machine and get CAD you can edit, with a first motion.
- **Physics simulation** with [MuJoCo](https://mujoco.org), to check whether the real machine could move that way.
- **PLC export:** a draft program from the motion timeline, for an engineer to finish.

## For contributors

Start with [Contributing](.github/CONTRIBUTING.md). It has the setup, the checks to run and the pull request rules.

<details>
<summary><b>What is in this repository</b></summary>
<br>

| Folder | What it is |
| --- | --- |
| [`apps/web`](apps/web) | The screens (Next.js) and the local helper that does the disk and AI work |
| [`apps/desktop`](apps/desktop) | The desktop app: a window around the web app, with its own Python |
| [`apps/worker`](apps/worker) | Python geometry worker, on OpenCascade: reads a STEP file and makes the 3D files |
| [`apps/toolbox`](apps/toolbox) | Python MCP tool box: how Kinora looks at a machine |
| [`packages/schema`](packages/schema) | The shape of every saved file and helper answer, checked with Zod |
| [`packages/workspace`](packages/workspace) | Everything that reads or writes Kinemate files, with the builder lock |
| [`packages/ai`](packages/ai) | The AI providers, their setup checks, and keys in the keychain |
| [`packages/geometry`](packages/geometry) | Runs geometry jobs in the worker and keeps their results |
| [`packages/viewer`](packages/viewer) | The 3D view in the browser, with three.js |
| [`packages/share`](packages/share) | Writes a machine as one offline HTML file |
| [`packages/speech`](packages/speech) | Voice input: speech models on this computer, or a cloud service |
| [`packages/programs`](packages/programs) | Starts and stops other programs |
| [`packages/design`](packages/design) | Design system: brand tokens, the logo and its motion |
| [`packages/test-machines`](packages/test-machines) | Machines built from code, with answer keys, for public tests |

</details>

## Docs

| Using Kinemate | How it works inside |
| --- | --- |
| [Motion and the timeline](docs/motion.md) | [Geometry](docs/geometry.md) |
| [Working with Kinora](docs/kinora-in-the-loop.md) | [Geometry worker](docs/worker.md) |
| [AI provider](docs/ai-provider.md) | [File formats](docs/formats.md) |
| [Voice](docs/voice.md) | [3D view](docs/viewer.md) |
| [Desktop app](docs/desktop.md) | [AI runs](docs/ai-runs.md) |
| [Builder lock](docs/builder-lock.md) | [Manual testing](docs/manual-testing.md) |
| [Workspace files](docs/workspace-files.md) | [Slow tests](docs/slow-tests.md) |
| [Sharing a machine](docs/share.md) | [Languages](docs/languages.md) |

## Licence

Copyright 2026 Yi Xian and Kinemate contributors.

Kinemate is licensed under the [Apache License 2.0](LICENSE). See [NOTICE](NOTICE) for third-party attributions.
