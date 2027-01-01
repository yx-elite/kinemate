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
  <a href="https://github.com/yx-elite/kinemate/releases/download/v0.1.1/Kinemate-0.1.1-mac-arm64.dmg"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/download-mac-dark.svg"><img alt="Download for macOS" src="docs/images/download-mac-light.svg" width="184" height="56"></picture></a>
  &nbsp;
  <a href="https://github.com/yx-elite/kinemate/releases/download/v0.1.1/Kinemate-0.1.1-win-x64.exe"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/download-windows-dark.svg"><img alt="Download for Windows" src="docs/images/download-windows-light.svg" width="184" height="56"></picture></a>
</p>

<p align="center">
  <a href="https://github.com/yx-elite/kinemate/releases"><img alt="Newest version" src="https://img.shields.io/github/v/release/yx-elite/kinemate?label=version&labelColor=0B0B0C&color=C6F432"></a>
  <img alt="Status: beta" src="https://img.shields.io/badge/status-Beta-C6F432?labelColor=0B0B0C">
  <a href="https://github.com/yx-elite/kinemate/actions/workflows/ci.yml"><img alt="CI" src="https://img.shields.io/github/actions/workflow/status/yx-elite/kinemate/ci.yml?branch=main&label=CI&labelColor=0B0B0C"></a>
  <a href="LICENSE"><img alt="Licence: Apache 2.0" src="https://img.shields.io/badge/licence-Apache_2.0-C6F432?labelColor=0B0B0C"></a>
  <img alt="The app is free and needs no account" src="https://img.shields.io/badge/app-free%2C_no_account-2EA043?labelColor=0B0B0C">
</p>

<p align="center">
  <b>English</b> · <a href="README.zh-CN.md">简体中文</a>
  &nbsp;|&nbsp;
  <a href="#how-it-works">How it works</a> ·
  <a href="https://github.com/yx-elite/kinemate-library">Library</a> ·
  <a href="#ai-providers">AI providers</a> ·
  <a href="#docs-and-contributing">Docs</a>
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

- **A motion timeline** that shows every step, and which step waits for which.
- **Kinora beside the 3D view.** Type or talk, and go back to any message.
- **Several cycles** for one machine, such as Normal, Reject and Cleaning.
- **Showcase tours and sharing:** a video, or one HTML file that plays offline.
- **Design changes:** import a newer STEP file, compare the two in 3D, and keep your motion.
- **Versions, looks and a Library** of sample machines to open.
- **Teamwork on a shared drive,** with no server.

## First start

- **macOS** (Apple chip): open the file and drag Kinemate into Applications.
- **Windows** (x64): the app is not signed yet, so you are asked twice at most. Edge says the file "isn't commonly downloaded": click **…**, **Keep**, then the arrow beside **Delete** and **Keep anyway**. Windows may say "Windows protected your PC": click **More info**, then **Run anyway**.

Kinemate keeps itself up to date. See [what is new](https://github.com/yx-elite/kinemate/releases) in each version.

## AI providers

Kinora runs on the AI you already have. The app needs no account and adds no cost of its own.

| Provider | Connect with |
| --- | --- |
| <img alt="" src="docs/images/ai/claude-code.svg" width="18" height="18">&nbsp;&nbsp;<b>Claude&nbsp;Code</b> | Claude plan or Anthropic API key **(recommended)** |
| <picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/ai/codex-dark.svg"><img alt="" src="docs/images/ai/codex-light.svg" width="18" height="18"></picture>&nbsp;&nbsp;<b>Codex</b> | ChatGPT plan or OpenAI API key |
| <img alt="" src="docs/images/ai/antigravity.svg" width="18" height="18">&nbsp;&nbsp;<b>Antigravity</b> | Google sign-in or Gemini API key |
| <img alt="" src="docs/images/ai/gemini-cli.svg" width="18" height="18">&nbsp;&nbsp;<b>Gemini&nbsp;CLI</b> | Google sign-in or Gemini API key |
| <picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/ai/opencode-dark.svg"><img alt="" src="docs/images/ai/opencode-light.svg" width="18" height="18"></picture>&nbsp;&nbsp;<b>OpenCode</b> | Any model service you set up in it |
| <b>Custom&nbsp;provider</b> | **Coming soon:** any OpenAI-compatible service, with your own key |

API keys stay in the computer's keychain. See [AI providers](docs/ai-provider.md).

## What's next

Planned, and not built yet: share links, a local MCP server for your own AI agent, steps that wait for sensor signals, 3D machines made from a description, physics checks, and PLC export.

## Docs and contributing

- **Using Kinemate:** [motion](docs/motion.md) · [Kinora](docs/kinora-in-the-loop.md) · [voice](docs/voice.md) · [sharing](docs/share.md) · [samples](docs/samples.md) · [all docs](docs)
- **Run it from source or help build it:** start with [Contributing](.github/CONTRIBUTING.md).

## Licence

Copyright 2026 Yi Xian and Kinemate contributors.

Kinemate is licensed under the [Apache License 2.0](LICENSE). See [NOTICE](NOTICE) for third-party attributions.
