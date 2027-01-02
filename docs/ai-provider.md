# AI provider

Kinemate uses AI to suggest how a machine moves. It doesn't have its own AI account. It talks to
the AI in one of these ways, and you choose which:

- **Use Claude Code** (recommended): your own Claude Code, with your own sign-in and plan.
- **Use an API key**: your own Anthropic API key, kept in the computer's keychain.
- **Use Antigravity, Gemini CLI or OpenCode**: your own copy of one of these programs, with its
  own sign-in, over the Agent Client Protocol (see [ACP programs](#acp-programs)).
- **Use Codex**: your own Codex, with your ChatGPT sign-in, an API key, or the provider set up in
  your Codex settings (see [Codex](#codex)).

You pick one on the welcome page or in Settings › AI (see [The screens](#the-screens)).

Before any chat exists, Kinemate checks that the way you chose really works. This page explains
the checks, exactly what Kinemate runs on your computer, and what it never keeps. It is written
for engineers and reviewers.

The code lives in `packages/ai` (`@kinemate/ai`). Only the local helper uses it, never a screen.
The shapes it hands to screens (`CheckResult`, `ProviderStatus`) live in
`packages/schema/src/provider.ts`.

## Adapters

Each way to the AI is an **adapter**: one object with one shape (`Adapter` in
`packages/ai/src/adapter.ts`). The rest of Kinemate talks only to that shape, so a new provider
plugs in without changing the helper or the screens. An adapter:

- says its `kind` (the way, as `settings.json` names it) and its **capabilities**: can it ask
  before a tool (`permissionPrompts`), does it tell a plan's limit (`planLimit`), can a chat go on
  from the same session (`resume`), can it search the web (`webSearch`), does it say the real
  cost at the end (`exactCost`), is each run paid for as it goes, so the spending limit applies
  (`paysPerRun`), and when a message you send while it works reaches it (`messages`: with the next
  answer of a tool, or only as the next turn). The helper and the screens read these, never the
  provider's name.
- runs the setup ticks (`checks` and `check`) and the quiet status (`status`).
- finds what a run needs (`connect`): for Claude Code, the program and, in API key mode, the key.
  When something is missing, it says what in words.
- lists its models (`listModels`), starts one turn of a chat (`startRun`), deletes a chat's
  session (`forgetSession`) and, with `planLimit`, reads the plan (`readPlan`).

`registry.ts` maps each kind to its adapter. `claude-code` and `api-key` are the Claude adapter
(`packages/ai/src/claude/`), in its two ways. `antigravity`, `gemini-cli` and `opencode` are the
ACP adapter (`packages/ai/src/acp/`), one for each program. `codex` is the Codex adapter
(`packages/ai/src/codex/`).

**What is shared and what is the adapter's own.** A run has two parts:

| Part | Where | What it does |
|---|---|---|
| Shared, the same for every provider | `run.ts` (`startRunWith`), `tools.ts`, `run-prompt.ts` | The run folder: questions, changes and answers, and the heartbeat. The clock that stands still while you answer. Handing in proposals. Asking you before a tool. Holding back a resumed session's first events until Kinora does something, and starting again from the chat so far when the session can't go on. The tool words, and which tools hand in a draft. Kinora's instructions, one text for every provider |
| The adapter's own | `claude/run.ts`, `claude/reader.ts` and the rest of `claude/` | Starting the program, giving it the instructions and the tool box, reading what it says as run events, its cost, and stopping it |

The settings of a run are split the same way. `RunSettings` holds what every run needs: the run
folder, Python, the message, the session to go on from (`resume`, `before`, `fresh`), the model and
effort, Ask first, the spending and quiet limits, and the callbacks. The adapter's own part comes
from `connect`: for Claude Code, its program and the API key.

**Tool names.** The shared part knows the tool box's tools by their own names (`overview`,
`part_info`, …) and the two web tools as `web_search` and `web_fetch`. The Claude adapter takes the
`mcp__kinemate__` off Claude Code's names, and maps `WebSearch` and `WebFetch` to the web names
(`toolOf` in `claude/reader.ts`). Any other tool keeps its program's own name, so it never passes
for one of the tool box's.

## The screens

**The welcome page** (`/welcome`, `apps/web/src/components/welcome/`). On first start, the Workspace page sends you
here. It is one panel in the middle of the window: a film of a machine that runs on the left, and on
the right three short steps, each with one question. The mark and the word "kinemate" play large in
the middle first, then land on the film. A click or a key skips that, and with less motion turned on
the page opens without it. Three small bars at the foot say how far you are, and the arrow at the top
left goes back.

1. **Set up your profile.** Your picture and your name, as your team sees them. A click on the
   picture draws another. **Skip** keeps your user name.
2. **Choose your AI provider.** The five AIs as logos in a row, in their own colours, with a green dot on
   each that is ready on this computer.
3. **Open your first machine.** Drop a STEP file, and it asks for one more thing: the name of the
   workspace. **Open machine** then makes the workspace, adds the file as its first module and opens
   it. You can also open a shared folder, or choose **Skip for now**.

The AI step looks at every AI at once. The first on the list that works is picked and its three ticks
start, with its own sign-in, without waiting for slower AIs further down. Under the logos stand the
picked AI's name and one line: "Checking…", then "Ready". The ticks themselves show only in Settings
and the AI menu. Nothing is saved yet, so you can still pick another.

An AI that isn't ready shows its next step in place of that line: why, then **Sign in** or the command
for a terminal, or for one that isn't installed **How to install**, which shows the command. **Check
again** then starts its ticks. When a tick fails, the line says what went wrong and the one thing to do,
and **Try again** runs the ticks again from that one. An AI that needs something and takes a key also
shows **Use an API key instead**, which opens a field for the key. The screen checks that an Anthropic
key starts with `sk-ant-` before it sends anything. Then **Check key** starts the ticks. A key that
passes them is kept in the keychain, but its AI is chosen only with **Continue**, like any other.

**Continue** turns on only when all three ticks passed, and saves the AI you picked. **Set up later**
goes on without one. Either way, the welcome page doesn't come back.

**The ticks in Settings.** They run one by one. A tick that fails says what went wrong and the one
thing to do: a link, or a command you can copy. **Try again** runs the ticks again from that one. Once
all three passed, they fold a moment later into one line, such as "3 checks passed · Answered in 2.2 s ·
US $0.0003"; a click on it opens them again (`FoldingChecks`). Ticks with a failed one never fold.

**Connect AI over a machine** (`connect-ai.tsx`). The chat and the compare page open the same list of AIs in a
dialog, so you never leave the machine. It works as the welcome page's step does (`useProviderSetup`): the first AI
that works is picked and tested, one that isn't ready shows its next step under its row, and **Use** saves the AI
once its ticks passed.

**The line over the chat's box** (`ai-line.tsx`). When the AI you use is signed out, not installed or too old, one
calm line says so. **Sign in** starts Claude Code's sign-in at once and waits for it. Any other problem opens the
dialog above on that AI. Once a check passes, the line goes away. Other problems may be over by the time you send, so
they never hold the box.

**The AI row.** A row at the foot of the sidebar, above your picture (`ai-row.tsx`), shows the AI's
status with a small dot. The dot is green when the AI is ready, red when there is a problem, and missing
when no AI is chosen. The row shows the mark of the AI you chose, and sparkles while none is set up.
Clicking it opens the AI menu. At the top is who the AI is: the account you signed in to the AI
with, such as your email, and the status. Below are **Test again** (runs the three ticks) and **AI settings**. When
there is a problem, the menu shows its fix at once, such as **Sign in**. The status is the quiet
status below, so opening a page never asks the AI anything. Every AI's mark
comes from one table (`provider-mark.tsx`), in the AI's own brand colours, in light and dark mode
alike: Claude Code's orange spark, and the colour marks of Gemini CLI and Antigravity. Codex (the
OpenAI mark) and OpenCode have no colour logo, so theirs take the full text colour. The colours live
in `providerColours` in `@kinemate/design`. The tabs in Settings, the first
start, the **Signed in as** row and the chat's model menu show the same marks,
the same whether the AI is ready or not. Only the sidebar's AI row shows the mark in one colour
(`mono`), like the sidebar's other icons. Gemini CLI's and Antigravity's colour marks come from Lobe
Icons (MIT, named in `NOTICE`); the others come from Simple Icons (CC0).

**Settings → AI settings.** One card, **AI provider** (`ai-settings.tsx`). At its top the five AIs
are tabs, the same `<Segmented>` as other choices in Settings (`ProviderTabs`), each with its mark in
its own colours. On a phone only the chosen tab shows its name. The screen
asks the helper for each AI by itself (`GET /api/provider/status`), so a slow program holds up only
its own tab. What each AI is called and says lives in one list, `PROVIDERS` in
`components/provider/providers.ts`.

A click on a ready AI's tab runs its three ticks, and the AI becomes the one you use once they
pass while its tab still shows. Another tab stops them: a test that answers after you looked away
never changes the AI you use. The screen saves the AI (`POST /api/provider`); a tick never does.
A click on one that isn't ready only shows its next step, and the AI you use stays; once you
finish its setup there (signed in, or **Check again** after installing it, or a key that passes),
its ticks run and it becomes the one you use. Under the tabs, the AI on the chosen tab:

- **Use <name>** (a ready AI you don't use, such as before any is set up) or **Test again** (the
  one you use): both run its three ticks.
- **Status**: the quiet status, with the line under it: "Runs on <host> (from your … settings)"
  when it follows a service of your own (`runsOn`), else who is signed in, or that it runs with your
  key, with **Active** on the one you use. With a problem it shows its next step and **Check
again**: for a missing program a command to copy, such as
  `npm install -g @openai/codex`. Antigravity's is its own installer, a `curl … | bash` line on
  macOS and Linux and a PowerShell line on Windows: the page shows the one for your system. Signed out, **Sign in** for Claude Code and "Open a terminal and run …" with the program's
  own command for the others. Claude Code also has **Sign out** while you are signed in.
- **Plan limits** (the AI you use, on a plan): see "Account and limits" below.
- **API key** (every AI but OpenCode): a field and **Check key**. The ticks run with the key, and it
  is saved only once it answered the test question; Claude Code then runs in API key mode. A saved
  key shows "Saved in your keychain" and **Remove key**, which asks first, also on Claude Code's tab
  while it runs with your sign-in. There it also has **Use key**, which runs the ticks of API key mode
  with the saved key and switches to it once they pass. While the key is in use, the row has
  **Use sign-in** instead, and the key stays saved. Removing the key of Claude Code in API key mode sets the AI back
  to "not set up"; any other AI, and Claude Code with your sign-in, goes on with its own sign-in.
- **Model** (once the AI is ready): one of the models the AI lists itself (`listModels`). It is
  saved for that AI in `models` of `settings.json`, and the chat's bar shows and changes the same
  one. An AI you never picked a model for runs on Opus 5.5 when it is Claude, else on the first
  model it lists. An AI that can't list its models gets no model, so its program uses its own
  default: Claude's model is never sent to another AI. The chat's model menu says it is asking the
  AI until its list comes, and "Uses its own default model." only once the AI answered with none.
- A note where an AI differs: on Codex "Ask first doesn't cover web search on Codex.", and on
  OpenCode "Add services with `opencode auth login`".

**Settings → AI settings → Account and limits.** A second card (`account-limits.tsx`). Its plan
limits stand in the AI provider card, under the AI you use (`PlanLimitsRow`). It reads
`GET /api/usage/account`, which asks the AI's program who is signed in and how much of the plan is
used. That question costs nothing. Claude Code gets a sealed session (`askQuietly` in
`claude/quiet-session.ts`) that sends no prompt, and `readPlan` (`claude/plan-usage.ts`) reads the
plan from it. Antigravity gets `agy usage` (see "Antigravity's plan" below). The helper keeps the
answer for 60 seconds, or until a test, a key or a sign-in in Settings (`aiChanges` in `status.ts`), as you
may be on another account then. It asks only when the adapter can read a plan (`planLimit` in its
capabilities, below). Until it has an answer, the screens show the limits the newest run of the
same AI saw.

- **Signed in as** (on a plan): the plan name, such as "Claude Max", and the email. A program that names neither shows "Antigravity plan". With an API key it says
  "API key · Pay as you go"; an AI that pays as it goes with no key of Kinemate's, such as OpenCode,
  says its own name (`withKey` of `GET /api/usage/account`).
- **Plan limits** (on a plan, in the AI provider card, with **Read** to ask again): every window the plan has, such as the 5-hour limit, the weekly
  limit and a weekly limit for one model, each with when it resets and a round bar. A window the
  program names itself keeps its name, such as "Gemini Models · 5-hour" (`name` in `PlanLimit`). The bar is green
  while under half is used, yellow from half and red from 80%. "Extra usage" says if the plan may go
  past its limits.
- **Spent** (off a plan): today, this week and this month. When the AI says no price
  (`exactCost` off), the row is marked **Estimated** and each sum says "about".
- **Spending limit per run**: a switch and $1, $2, $5 or $10. It only applies to an API key (or
  Claude Code through a gateway of your own), where
  it is on unless you turn it off (`spendingLimitOn` and `spendingLimitUsd` in `settings.json`). On a
  plan it is off and locked, because the plan's own limits stop runs. An AI that says no price
  (`exactCost` off), such as Codex on an API key, is held to it by Kinemate's estimate; a run on a
  model with no price doesn't start while the limit is on (see [The spending
  limit](#the-spending-limit)). Whether it is a plan comes from how your AI is reached
  (`planLimit` of `GET /api/usage/account`), so Codex on an API key shows the API key's card.
- **All runs**: opens the Usage page.

**Settings → Usage.** Every run on this computer (`components/usage/`, from
`GET /api/usage/report`): the last 7 days, 30 days or 12 months; filters for provider, workspace,
model and how a run ended; totals and the split by provider; a heatmap for 30 days and bars for 7
days and 12 months (runs, cost or tokens); and a table of runs, 15 to a page, with what you asked,
the tokens and the cost. The provider list comes from the runs, so a new way to the AI shows up on
its own.

**The usage in the sidebar.** While the sidebar is open, the AI row also says who pays and how much is
used. On a plan it shows the plan name and the limit you are nearest to; with an API key, what
today cost. Point at it, or reach it with the keyboard, and the rest rises from behind it: the email
and every limit, or what this month cost. It reads `GET /api/usage` and
`GET /api/usage/account` when a page opens, when the window comes to the front, once a minute, and
as soon as you choose another AI. It keeps the old AI's usage until the new one answers. Until the
AI is set up, the row only says **Set up AI**.

**How the screens talk to the helper.** Screens never use `@kinemate/ai` (a lint rule checks
this). They call these helper routes:

| Route | What it does |
|---|---|
| `GET /api/provider` | The quiet status of the AI you use |
| `GET /api/provider/status?kind=` | One AI as Settings lists it, chosen or not: its quiet status, whether it takes a key, and whether one is saved (`ProviderEntry`). Never the key |
| `POST /api/provider/check` | Runs one tick: `{ mode, step, apiKey? }`. It never saves the choice: the screen does, with `POST /api/provider` |
| `POST /api/provider` | Saves `{ kind }` as the AI you use, after its ticks passed: in Settings once they pass while its tab shows, on the welcome page with **Continue** |
| `POST /api/provider/later` | "Set up later" |
| `POST /api/provider/key` | Saves `{ kind, apiKey }` in the keychain, a key typed for an AI other than Claude once its test question passed with it. The screen sends it only for its newest try |
| `DELETE /api/provider/key` | Removes the saved key of `{ kind? }`, or of the AI you use. Claude Code in API key mode, when it is the one you use at that moment, goes back to not chosen |
| `GET /api/ai/models?kind=` | The models an AI offers: `kind`'s, or those of the one you use |
| `POST /api/provider/sign-in` | Starts signing in (below), and answers at once |
| `GET /api/provider/sign-in?wait` | The sign-in as it is now. While it waits, the answer holds on up to 25 s for news |
| `DELETE /api/provider/sign-in` | Cancels the sign-in |
| `POST /api/provider/sign-out` | Signs Claude Code out (below), and answers with a fresh "You are signed in" tick |

`settings.json` keeps `provider` (`{ "kind": "claude-code" }`, `"api-key"`, `"codex"`,
`"antigravity"`, `"gemini-cli"`, `"opencode"`, or `null`), `models` (the model you picked for each
way, such as `{ "codex": "gpt-6.2-sol" }`) and `welcomed`, which is `true` once you chose a way or
chose "Set up later". Older files without `welcomed` read as `false`.

**See the welcome page again**, for testing: quit Kinemate, open `settings.json` (Settings → About
shows where it is), set `"provider": null` and `"welcomed": false`, and start Kinemate again. Or
on a Mac, start it with a new, empty settings folder, so your own settings stay as they are:

```sh
KINEMATE_HOME="$(mktemp -d)" pnpm dev
```

## The three checks

Each check is one tick on the screen. The screen asks for one tick at a time, so they appear one
by one. The order is set once, in `CHECK_STEPS`.

**Use Claude Code**

| Tick | How | Costs anything? |
|---|---|---|
| Claude Code is installed | Find `claude`, then run `claude --version` | No |
| You are signed in | Run `claude auth status --json`, and read `loggedIn` and `email` | No |
| Test question answered | Ask one sealed question (below) | A tiny part of your plan |

**Use an API key**

| Tick | How | Costs anything? |
|---|---|---|
| Claude Code is installed | The same as above. Kinemate passes the key to Claude Code, so it is still needed | No |
| The key works | Ask the same sealed question, with only this key | About US $0.0001 |
| The key is saved | Save it in the keychain, then read it back to be sure | No |

The key is saved only right after it answered the test question. A key that fails is never
saved, even if something asks to save it straight away.

There is also a **quiet status** for the AI button. It only checks "installed" and "signed in"
(or "a key is saved"), never asks the AI anything, and remembers its answer for 60 seconds, for
each AI by itself (`status.ts`), because Settings shows them all. Any tick clears that memory, so
the button never shows an old answer after you test again.

## What Kinemate runs on your computer

Kinemate starts your own Claude Code. It never uses a copy of its own: the copies that the Agent
SDK normally installs are blocked in `pnpm-workspace.yaml`.

| When | Command | Time limit |
|---|---|---|
| Installed | `claude --version` | 10 s |
| Signed in | `claude auth status --json` | 10 s |
| Test question | `claude` through the Agent SDK, with the flags below | 30 s |
| Sign in (you click **Sign in**) | `claude auth login --claudeai` | 5 min |
| Sign out (you click **Sign out**, then confirm) | `claude auth logout` | 15 s |
| Finding Claude Code, once per helper start (Mac and Linux only) | Your login shell, `$SHELL -ilc`, to print its search path | 5 s |

Every program starts without a shell (except the login shell question, which *is* a shell), so no
text is ever read as a command.

### The sealed test question

The question is: "Reply with the single word: ready." The Agent SDK (pinned to exactly
`0.3.353`) starts Claude Code with these flags:

```
claude --output-format stream-json --verbose --input-format stream-json
       --thinking=disabled --effort=low --max-turns=1 --max-budget-usd=0.05 --model=haiku
       --permission-prompt-tool=stdio --tools= --setting-sources=
       --strict-mcp-config --no-session-persistence
```

| Setting | What it does |
|---|---|
| `--setting-sources=` | Ignores your personal Claude Code settings |
| `--tools=` | No file, terminal or web tools |
| `--strict-mcp-config`, with no servers | No MCP servers at all |
| `--no-session-persistence` | Leaves nothing in your Claude Code history |
| `--model=haiku` | The cheapest Claude model (today Claude Haiku 5.5) |
| `--effort=low`, `--thinking=disabled` | The least work: no thinking before the one-word answer |
| `--max-turns=1`, `--max-budget-usd=0.05` | It can never run long or cost much |
| `--permission-prompt-tool=stdio` | Any tool request comes back to Kinemate, which always says no |

It also runs in a new, empty temporary folder, so it can't see your files. The folder is deleted
afterwards, even when the question fails or hangs. After 30 seconds Kinemate stops Claude Code.

A real run on a Mac with Claude Code 2.1.337 took about 1.1 seconds inside Claude Code and cost
US $0.00013.

### The environment

The Agent SDK replaces Claude Code's environment completely, so Kinemate passes a full copy of
yours, cleaned. Everything else stays, such as `PATH`, `HOME` and `CLAUDE_CONFIG_DIR`.

| Mode | Removed | Added |
|---|---|---|
| Both | `CLAUDECODE`, `CLAUDE_AGENT_SDK_VERSION`, `CLAUDE_PID`, `CLAUDE_EFFORT`, and every `CLAUDE_CODE_*` name except the ones you set on purpose (below). Kinemate may itself be started from a Claude Code terminal, and these would confuse the Claude Code it starts | |
| Claude Code | `ANTHROPIC_API_KEY`, and an `ANTHROPIC_AUTH_TOKEN` with no address, so a stray key in your shell never bills you by surprise. An address with no token (below) | Your own model service (below) |
| API key | `ANTHROPIC_API_KEY`, `ANTHROPIC_AUTH_TOKEN`, `CLAUDE_CODE_OAUTH_TOKEN` and the cloud switches, so the check proves this key and nothing else | `ANTHROPIC_API_KEY` = the key |

In Claude Code mode these `CLAUDE_CODE_*` names are kept, because you set them yourself:
`CLAUDE_CODE_OAUTH_TOKEN`, `CLAUDE_CODE_USE_BEDROCK`, `CLAUDE_CODE_USE_VERTEX`,
`CLAUDE_CODE_USE_FOUNDRY` and `CLAUDE_CODE_GIT_BASH_PATH`. API key mode keeps only
`CLAUDE_CODE_GIT_BASH_PATH`. On Windows, names match whatever their case.

**Your own model service.** Runs load none of your Claude Code settings (`--setting-sources=`), so
a gateway or another model service you set there would be lost. In Claude Code mode Kinemate reads
only these names from the `env` block of `settings.json` in your Claude Code folder
(`CLAUDE_CONFIG_DIR`, else `~/.claude`; a file saved with a byte-order mark is read too), and adds them to the environment: `ANTHROPIC_BASE_URL`,
`ANTHROPIC_AUTH_TOKEN`, `ANTHROPIC_MODEL` and every `ANTHROPIC_DEFAULT_*_MODEL`
(`yourClaudeProvider` in `claude/environment.ts`). Nothing else of the file is read, and the token
is never logged, saved or shown. The same names in your shell count too, and your settings win, as in
Claude Code itself. API key mode takes nothing from the file, and takes an `ANTHROPIC_BASE_URL`
out of your environment too: Kinemate's key goes only to Anthropic.

**An address goes only with its token** (`modelService` in the same file). When Claude Code gets
another address and no token, it sends your own Claude sign-in there. So Kinemate follows an
address only with an `ANTHROPIC_AUTH_TOKEN`:

| Your shell and your settings name | Claude Code runs on |
|---|---|
| An address and its token, in one place or one in each | That address, with that token |
| An address in both | The one in your settings, when its token is there too, else Anthropic. A token in your shell is for the address beside it, and never goes to the other one |
| An address and no token for it | Anthropic, with your own sign-in. The address, its models and its `ANTHROPIC_CUSTOM_HEADERS` stay out |
| A token and no address | Anthropic. A token in your settings is used, one in your shell is not |

So a gateway that takes your key another way, such as `ANTHROPIC_API_KEY` or `apiKeyHelper`, or that
passes your own sign-in on, is not followed: name it with an `ANTHROPIC_AUTH_TOKEN`. The status then says
"Doesn't run on <host>: its key is missing", in Settings, the AI menu and an empty chat. When Claude Code
runs anywhere but on `api.anthropic.com`:

- The status says "Runs on <host> (from your Claude Code settings)", or "(from an environment
  variable)" when your shell names the address (`runsOn`).
- The test question's tick says so too, and that web search may not work there: Claude's web
  search runs on Anthropic's own servers.
- The cost is not exact: Claude Code prices a run at Anthropic's prices, which may not be what the
  service charges. There is no Claude plan to read either (`claudeCapabilities`).
- Each run counts as paid as it goes (`paysPerRun`), so the spending limit applies, as with an API
  key. Claude Code holds it by its own estimate (`maxBudgetUsd`), and so does Kinemate, from the
  cost Claude Code says while it runs (see [The spending limit](#the-spending-limit)).

A probe with Claude Code 2.1.337 and a stand-in gateway on this computer, with an empty Claude Code
folder whose `settings.json` named the gateway and a token: the status was ready with "Runs on
127.0.0.1:<port>", and the test question went to the gateway's `/v1/messages` with that token.
A second one with Claude Code 2.1.357, a made-up sign-in and the gateway in the shell: with a token,
the gateway got only that token. With none, Claude Code by itself sent it the sign-in, and started
by Kinemate it sent the gateway nothing.

## Signing in and out

**Sign in.** When Claude Code is installed but you are not signed in, the "You are signed in" tick
shows a **Sign in** button. It shows wherever that tick does: the welcome page, Settings and the AI
menu. Settings also shows it on the status row.

1. Kinemate runs `claude auth login --claudeai` in your own Claude Code. It uses the same cleaned
   environment as Claude Code mode, no shell, and nothing to type.
2. Claude Code opens your browser at Claude's own sign-in page. You sign in there.
3. Claude Code notices, saves the sign-in itself, and ends. Kinemate checks "You are signed in"
   again, and the ticks go on to the test question by themselves.

Kinemate never reads what Claude Code prints, and nothing is logged or saved. Claude Code also
prints a backup link, but that link leads to a sign-in that asks you to paste a code back into
Claude Code, which only works in a terminal. So if your browser didn't open, use the terminal way
below.

Only one sign-in runs at a time. **Cancel** stops it. After 5 minutes Kinemate stops it by
itself. Either way it ends Claude Code and offers **Sign in** again. If a sign-in fails, the
screen shows Claude Code's own words.

If you prefer a terminal, the tick still shows the command: `claude auth login`.

**Sign out.** Settings → AI settings has **Sign out** while you are signed in with Claude Code. It
runs `claude auth logout`. Kinemate uses your own Claude Code login, so **this signs Claude Code out
on the whole computer**: in your terminal and in every other app that uses Claude Code. That is
why it always asks first. Afterwards the status shows **Sign in**, so one click signs you in again.

## What Kinemate never keeps

- **Your organisation and account ids.** `claude auth status --json` prints them, but Kinemate
  reads only `loggedIn`, `authMethod` and `email`. The rest is dropped as the answer is read, so
  it never enters a Kinemate object, a log or a screen.
- **Your email, on disk.** The AI menu shows the email you signed in with, so you can see which
  account Kinemate uses. It lives only in the helper's memory and the screen's status. It is never
  written to `settings.json`, a workspace or a log, and the "You are signed in" tick never shows it.
- **Your Claude login.** Claude Code does the sign-in, in your browser, even when you click **Sign
  in** in Kinemate. Kinemate never sees or stores the login token.
- **Your API key anywhere but the keychain.** It is never in `settings.json`, a log or an answer
  to the browser. While checking, Kinemate keeps only a fingerprint (a SHA-256 hash) in memory, to
  know which key just passed.

## Where the key lives

In the computer's own keychain, through `@napi-rs/keyring`:

- Mac: the Keychain, service `Kinemate`, account `anthropic-api-key`.
- Windows: the Credential Manager, under the same names.

Each way to the AI that takes a key has its own entry (`keySecret` of its adapter):
`anthropic-api-key` (Claude Code), `gemini-api-key` (Gemini CLI), `antigravity-api-key` (a Gemini
key for Antigravity) and `codex-api-key` (an OpenAI key for Codex). `openai-api-key` and
`speech-service-api-key` belong to voice input (see [voice.md](voice.md)). A key typed on the screen goes in `apiKey` of `POST /api/provider/check`: the
signed-in tick and the test question then use it instead of the saved one. No tick saves it:
the test question only notes that it answered (`noteKeyThatWorked` in `key-check.ts`). Once the last
tick passed, the screen saves it with `POST /api/provider/key` (`saveKeyThatWorked`), only for the
newest try it still shows, so a test that answers late never puts an older key over a newer one. A
key that never answered is refused. Claude Code works the same way with its own "key-saved" tick,
which the screen also asks for only in its newest try. A saved key wins over
the program's own sign-in, and the status and the connection say which one a run uses (`via`:
`key` or `sign-in`). `DELETE /api/provider/key` removes the key of the AI you chose; only Claude Code
in API key mode then goes back to not chosen, the others to their own sign-in. Whether it is still
the one you chose is read once the key is gone, so an AI chosen meanwhile in another window stays.

| Program | How the key reaches it |
|---|---|
| Gemini CLI | `GEMINI_API_KEY` in its environment, and `security.auth.selectedType: "gemini-api-key"` in the settings Kinemate writes into the chat's folder, which win over a Google sign-in your own settings choose |
| Antigravity | `GEMINI_API_KEY` in its environment, and `--gemini-dir` pointing at a folder of its own in the chat's folder (`antigravity-key`), whose `antigravity-cli/settings.json` says `"modelProvider": "gemini"`. Your own agy settings, MCP servers, plugins and sign-in stay out of the run |
| Codex | `KINEMATE_OPENAI_API_KEY` in its environment, and a provider of Kinemate's own in the run's Codex settings (`kinemate-openai-key`: OpenAI's address, `env_key` naming that variable). Codex's app server takes no key from its environment for OpenAI itself, and logging in with the key would write it to a file. Your sign-in is not copied |

No key is ever written to a file. With a key a run pays as it goes and has no plan (`paysPerRun`
on, `planLimit` off). Proven with keys the services refused, which costs nothing: agy 1.5.25 and
Codex 0.178.0 sent the key to Google and OpenAI (Kinemate's own check said "key-rejected"), and
Gemini CLI 0.74.1 used the key against the stand-in model even with your settings choosing a Google
sign-in. No run with a real key has been made.

The key is stored as UTF-8 bytes. Kinemate reads it back as bytes too, because that read fails
loudly when the keychain is locked or broken. A broken keychain then shows as a keychain
problem, and never as "no key saved". That holds for every program that takes a key: its ticks,
its status and its runs stop at the keychain problem (`typedOrSaved` in `key-check.ts`), so a run
never quietly goes on with the program's own sign-in instead of your key. Only a keychain with no
key saved goes back to the sign-in. The first time, your Mac may ask you to let Kinemate use the
keychain.

## How Kinemate finds Claude Code

It stops at the first place that works:

1. `KINEMATE_CLAUDE_PATH`, if set. Tests use it to point at a fake. People never need it.
2. The helper's own search path (`PATH`).
3. Your terminal's search path. A helper started from a browser or the Dock may have a shorter
   `PATH` than your terminal, so on Mac and Linux Kinemate asks your login shell once.
4. The folders that Claude Code's installers use: `~/.local/bin`, `~/.claude/local`,
   `/opt/homebrew/bin`, `/usr/local/bin`, and npm, pnpm and Bun folders. On Windows:
   `%USERPROFILE%\.local\bin`, `%APPDATA%\npm`, `%LOCALAPPDATA%\pnpm`, and WinGet's `Links` and
   `Packages` folders.

On Windows, npm and pnpm install a `claude.cmd` launcher. A `.cmd` file can't start without a
shell, so Kinemate finds the real program behind it: first in npm's usual place next to the
launcher (`node_modules\@anthropic-ai\claude-code\bin\claude.exe`, then `...\cli.js`), then by
reading the paths written inside the launcher. If the launcher points nowhere, Claude Code counts
as missing. A `.js` program runs with Node, and an `.exe` runs on its own.

## Problems and their fixes

Kinemate reads the Agent SDK's typed errors, not Claude Code's wording, so an update to the
wording doesn't break it.

| What Claude Code says | Problem | What the screen says | Fix |
|---|---|---|---|
| Can't be found, or `--version` fails | `missing` | Kinemate can't find Claude Code on this computer. | Install Claude Code (link) |
| `loggedIn: false` | `signed-out` | Claude Code is installed, but you are not signed in. | **Sign in** button, or run `claude auth login` |
| Error `authentication_failed`, in Claude Code mode | `signed-out` | The same | The same |
| Error `authentication_failed`, in API key mode | `key-rejected` | This key was rejected. | Get a new key (link) |
| Error `billing_error` | `billing` | Your API account has no credit. | Add credit (link) |
| A `rate_limit_event` with status `rejected`, or error `rate_limit` | `usage-limit` | You reached your Claude usage limit. It resets at 3:00 PM. | None. Wait for the time shown |
| "does not support this model; version X or newer is required" | `too-old` | Update Claude Code to version X or newer. | Run `claude update` |
| The keychain refuses to save or read | `keychain` | The keychain didn't let Kinemate save or read your key. | None |
| Any other error, or no answer in 30 s | `failed` | Claude Code's own words | None |

## How it is tested

- **A fake Claude Code** (`packages/ai/test/fake-claude.mjs`) answers `--version`,
  `auth status --json`, `auth login`, `auth logout` and the test question, in each case above.
  Its `auth login` prints what the real one prints and "opens" the page with `BROWSER`, which tests
  set to a fake browser that only writes the page down. It ends signed in once the test writes a
  file, as if you had finished in the browser. Its messages are copied from
  real runs. It writes down its arguments and environment, so tests can check the sealed flags,
  the cleaned environment and that the key goes only where it should. Its sign-in answer includes
  a fake email and organisation. The tests check the organisation never comes out the other side,
  and the email comes out only in the AI status.
- **Browser tests** start the helper with the fake (`KINEMATE_CLAUDE_PATH`) and a test-only
  keychain name (`KINEMATE_KEYCHAIN_SERVICE`). The helper keeps running between tests, so a test
  picks what the fake says by writing it to a file: the fake reads `FAKE_CLAUDE_CASE_FILE` each
  time it starts. The tests cover the welcome page (by mouse and by keyboard only), the AI menu and
  Settings, and check that a key never reaches `settings.json` or anything the page receives. The
  other four AIs count as not installed there, whatever the computer has: `KINEMATE_CODEX_PATH` and
  the like point at no file. A test that needs one of them ready stands in the helper's answers for
  it (`page.route`).
- **One recorded real run** (`packages/ai/test/recordings/test-question-ok.jsonl`). A unit test
  plays it back through the same reading code and expects a tick. The recorder keeps only the
  fields Kinemate reads (`recorder` in `claude/recording.ts`), so ids, folders, account details, skill
  names and the plan's usage share are never saved, and a test checks the saved file. To
  record it again, for example after updating the Agent SDK, run this on your own computer. It
  asks your real Claude Code once:

  ```sh
  KINEMATE_RECORD_CLAUDE=1 pnpm exec vitest run packages/ai/src/claude/record-claude.test.ts
  ```

  Look at the file by eye before you commit it.
- **The keychain tests** use the real keychain, under a service name made for each test, and
  remove what they saved.
- **Windows launchers.** Tests write npm-style and pnpm-style `claude.cmd` launchers and start
  the fake through them. This runs on every computer, because it only reads the launcher's text.

### The test kit for adapters

Tests can't install every provider's program, so `packages/ai/src/testing/` has a kit that stands
in for them. It is in `@kinemate/ai/testing`.

**Transcripts** (`transcript.ts`). A transcript writes down one conversation with a program, one
JSON value per line (NDJSON):

```
{"type":"transcript","provider":"…","protocol":"json-rpc","version":"1.2.3","scenario":"one turn","note":"…"}
{"type":"send","label":"initialize","frame":{"id":0,"method":"initialize","params":{"cwd":"<workspace>"}}}
{"type":"receive","label":"initialized","frame":{"id":0,"result":{}},"afterMs":10}
{"type":"exit","status":0}
```

The first line is the header: which provider, protocol and version, the scenario, and a note.
Then `send` is a frame Kinemate must send, in this order; `receive` is what the program answers,
`afterMs` after the line before; `tool` calls one of the tool box's tools, as a program does
(`{"type":"tool","label":"ask_engineer","name":"ask_engineer","args":{…}}`): the fake starts the
tool box from the last `mcpServers` Kinemate sent and goes on once the tool answers; and `exit`
ends the program. Two placeholders: `"<any>"` fits any
value, or any text when it stands inside a string, and `"<workspace>"` is the folder the test
works in. The fake doesn't know that folder by itself: give it as `workspace` on the fake's answer
(`FakeAnswer`), such as `{ transcript, workspace: folder }`. Without it, `"<workspace>"` only fits
the words `<workspace>` themselves. Objects must have the same keys, so a field Kinemate adds by
mistake fails too.

`Replayer` plays the program's side. When Kinemate sends a frame that doesn't fit, it throws
`TranscriptMismatch`, which says the line, its label, and the frame it expected and got.
`finish()` fails when part of the transcript was never used.

**Fake programs** (`fake-program.ts`). `writeFakeProgram(folder, name, answers, env)` writes a fake
command-line program: a `.mjs` stub, a launcher (a `sh` script on macOS and Linux; a `.cmd` file
with Windows line ends on Windows), and a JSON side file. The side file says what it answers, by
its arguments: words on its output and errors, an exit code, never ending (`hang`), or a whole
transcript played over its input and output. It also holds the environment the fake adds to its
own, so an adapter that cleans the environment can't change what the test asked for. The fake
writes down each start (its arguments, folder and environment), how much of its transcript it
used, and any mismatch. Use it for version checks, argument checks, exit codes and error words.

**The contract** (`contract.ts`). Every adapter must pass the same cases, started through its own
`startRun` on the two-part machine, with the real tool box:

| Case | The fake program | The run must |
|---|---|---|
| One turn | Says something, ends the turn | End `done`, with the words, and the program gone |
| Two turns | The same, twice | Go on from the first turn's session in the second |
| Stop | Says something, then keeps working | End `stopped` when told, and the program gone |
| A tool box question | Asks `ask_engineer` | Show the question, take the answer, end `done` |
| A permission | Asks to use a tool that isn't the tool box's | Ask you, take the answer, end `done` |
| A failed turn | Ends with an error | End `failed` with the program's words |
| A usage limit | Stops at the plan's limit | End `plan-limit` |
| A crash | Exits in the middle of the turn | End `failed`, not hang |
| A hang at start | Never answers | End on the time limit, not hang |
| The shared chat | On the test conveyor: looks at the whole machine, searches for the stoppers, asks which way they move, hands in what moves, says so | Show the same four tool rows, the same question card, take "Up", save the same proposal, and end `done` with the same kind of usage line, every call having reached the real tool box and been taken |

**The shared chat** (`testing/shared-chat.ts`) is one Kinora turn that every provider must turn
into the same thing on screen, so the engineer sees no difference but the engine's name. It runs on
the test conveyor, built once per test file with its part list as the helper builds it (a few
seconds), and hands in the proposal a real Claude run handed in, which scored 12/12
(`test/shared-chat/conveyor-proposal.json`). The fake programs write down each call they made of the
real tool box, and whether the tool box took it, so the test checks the calls reached it, not only
what the program said about them. Codex's, Gemini CLI's and OpenCode's are recorded from the real
programs against the stand-in model, like their other cases. Antigravity can't run on the stand-in,
so its is built from its real recordings, like its other cases. Claude Code's is played by the
stand-in Claude Code, which speaks Claude Code 2.1.337's messages. Record one again with
`--scenario "shared chat"` on the recorders below.

**Commands, skills and instructions.** Kinora's commands (`/find`, `/real`, `/check`, `/fill`,
`/views` and `/tour`) and your skills are written once, in `kinoraCommands` and `skillCommand` in
`@kinemate/schema`, and reach every AI the same way: as the turn's message (`turnMessage`). None is
turned into a program's own skill or command format, so none can drift. Kinora's instructions are
one text, `RUN_INSTRUCTIONS`, which each adapter only delivers: Claude Code's system prompt, Codex's
`developerInstructions`, Antigravity's `systemPrompt.append`, and a `GEMINI.md` or `AGENTS.md` in
the chat's folder for Gemini CLI and OpenCode. The contract checks it for every adapter: each command
and a skill must reach the program whole, with the instructions.

Each adapter has a small driver: for each case it readies its fake and gives the connection, and
it tells what the fake saw (`seen`): every text Kinemate gave it and each call it made of the tool
box. An adapter that can't support a case opts out of it with the reason, which shows in the test
run. The Claude adapter's driver (`claude/contract.test.ts`) plays each case with the stand-in
Claude Code above. The ACP adapter's (`acp/contract.test.ts`) and Codex's play a transcript for
each program and case (`playedFakes`; see [ACP programs](#acp-programs)).

## ACP programs

Antigravity (`agy`), Gemini CLI (`gemini`) and OpenCode (`opencode`) speak the Agent Client
Protocol (ACP): JSON-RPC messages, one per line, over the program's input and output. One adapter
(`packages/ai/src/acp/`) talks to all three, through the ACP SDK (`@agentclientprotocol/sdk`,
pinned exactly). What differs between them is data, one `AcpProgram` each in `acp/programs.ts`:
how to start it, where Kinora's instructions go, its tool names and its capabilities. Kinora gets
the same tool box, instructions, questions and approval cards as on Claude Code.

**Starting it.** Kinemate starts the program itself, never through a shell, in the chat's own
folder:

| Program | Command | What it gets in its environment | Oldest version |
|---|---|---|---|
| Antigravity | `agy acp` | `AGY_CLI_DISABLE_AUTO_UPDATE=true`, so it can't update itself in the middle of a run | 1.5.5 |
| Gemini CLI | `gemini --acp --approval-mode default --allowed-mcp-server-names kinemate --extensions none` | `NO_BROWSER=true`, so a signed-out start doesn't open your browser, and `GEMINI_CLI_TRUST_WORKSPACE=true` and an empty `GEMINI_RESTRICTED_MODE` for the chat's folder. A saved Gemini API key goes in as `GEMINI_API_KEY` | 0.74.1 |
| OpenCode | `opencode acp` | `OPENCODE_CONFIG_CONTENT` with Kinemate's permission rules, an empty `OPENCODE_PERMISSION`, and `OPENCODE_PURE`, `OPENCODE_DISABLE_CLAUDE_CODE`, `OPENCODE_DISABLE_EXTERNAL_SKILLS`, `OPENCODE_DISABLE_AUTOUPDATE` and `OPENCODE_DISABLE_LSP_DOWNLOAD` | 1.19.6 |

Then it sends `initialize`, starts a session (`session/new`) and sends your message
(`session/prompt`). When the program offers the model and the effort as choices, Kinemate picks
the ones you chose with `session/set_config_option`; a model it doesn't offer leaves its default.

**Finding it.** `findAcpProgram` (`acp/find-program.ts`) looks, in order, at
`KINEMATE_<KIND>_PATH` (such as `KINEMATE_ANTIGRAVITY_PATH`, for tests), your search path, your
terminal's search path, and the folders its installers use (such as `~/.gemini/bin` for agy, and
npm's, pnpm's and Homebrew's). On Windows it tries each ending in `PATHEXT` it can start
(`.com`, `.exe`, `.bat` and `.cmd`). An npm `.cmd` launcher can't start without a shell, so
Kinemate starts the script behind it with Node instead, as for Claude Code.

**Kinora's instructions.** They go where each program reads them:

- **Antigravity**: in `_meta.antigravity.systemPrompt.append` of `session/new`, only when
  `initialize` advertises that place (`agentCapabilities._meta.antigravity.systemPrompt.append`).
  An agy that doesn't advertise it refuses the run, so Kinora never runs without its instructions.
  `_meta` also asks agy to start the tool box with the session (`eagerMcpServers: ["kinemate"]`).
  Going on from a session sends no instructions: agy kept them.
- **Gemini CLI** and **OpenCode**: in a file in the chat's folder, written before every start:
  `GEMINI.md` and `AGENTS.md`. Kinemate marks the file as its own on its first line, and takes away
  the other program's file when a chat moves from one to the other.

**Tools.** The tool box goes in `mcpServers` of `session/new`, `session/load` and `session/resume`:
a stdio server named `kinemate` (agy allows 64 characters at most), the `.venv` Python running
`-m kinemate_toolbox <run folder>`. Each program names its tools in its own way, and the reader
(`acp/reader.ts`) maps them back to the tool box's names: agy says `mcp_kinemate_overview`, Gemini
CLI `mcp_kinemate_overview` or `kinemate__overview`, OpenCode `kinemate_overview`. Each program's
web tools (agy's `search_web` and `read_url_content`, Gemini CLI's `google_web_search` and
`web_fetch`, OpenCode's `websearch` and `webfetch`) become `web_search` and `web_fetch`. Older
programs leave out the call's `name`, so the reader then looks in its title and its id. A call that
gives its `name` is known by it alone, because a title may hold the model's own words. Gemini CLI
tells no call's input either, only a title with it in words, such as "search_parts(text: Stopper)":
the reader reads the input from that (`titleInput`), so its row says `Searching for "Stopper"` as on
every other AI. The shared chat found this: before, the row said `Searching for "undefined"`.

**Permissions.** When the program asks before a tool (`session/request_permission`):

- A tool box or web tool runs without asking you, unless you chose Ask first. Then you get the
  same approval card as on Claude Code. Kinemate always picks "allow once", never "allow always":
  a program may keep an "always", and Ask first, turned on later, would then never ask.
- Any other tool of the program's own, such as its shell, file edits or file writes, is refused at
  once, without asking you. So is any call whose kind says it touches this computer (`read`,
  `edit`, `delete`, `move`, `execute`), whatever its name.

**Locked down.** Gemini CLI and OpenCode would also offer the model their own tools: reading any
file, searching folders, the shell, edits, and your own MCP servers, plugins and extensions. Each is
locked down in its own settings, so the model never even sees those tools:

- **Gemini CLI**: before every start Kinemate writes `.gemini/settings.json` into the chat's folder
  (and into the empty folder a check runs in). It comes after your own settings. `tools.core` lists
  the only tools Gemini CLI offers: `google_web_search`, `web_fetch` and each tool box tool by its
  whole name (`mcp_kinemate_overview` and so on; a pattern such as `mcp_kinemate_*` is offered but
  then refused when called). `tools.confirmationRequired` lists the same tools, so each asks
  Kinemate first. `tools.allowed`, `tools.discoveryCommand` and `tools.callCommand` are emptied,
  because tools your own command finds are offered when your `tools.allowed` names them.
  `hooksConfig.enabled` is false, so your hooks don't run your own commands.
  `--allowed-mcp-server-names kinemate` leaves out your own MCP servers, even ones you trust, and
  `--extensions none` your extensions. `GEMINI_RESTRICTED_MODE` is emptied, because in restricted
  mode Gemini CLI skips the settings in the chat's folder. Only system settings come after
  Kinemate's, and Gemini CLI reads them only from a file the computer's administrator owns.
- **OpenCode**: `OPENCODE_CONFIG_CONTENT` adds permission rules on top of your settings, on the whole
  program and on its `build` agent (an agent's own rules come last), which stays the default and a
  primary agent (a `build` of yours made a subagent would leave the run on another agent with your
  rules): `"*"` and `"**"` deny, then
  `kinemate_*`, `websearch` and `webfetch` ask. OpenCode takes the last rule that matches, and hides
  a tool whose last rule denies it everywhere. Your own keys keep their place when OpenCode merges
  settings, so a `"*": "allow"` of yours would stay first; `"**"` is a key no one writes, so it comes
  after yours. `OPENCODE_PURE` turns your plugins off, which run as code inside OpenCode. Your
  providers, models and sign-ins stay (see [Other services through OpenCode](#other-services-through-opencode)).

`pnpm --filter @kinemate/ai probe:acp -- --kind opencode|gemini-cli --program <path> [--ask]`
proves it on a real program, with no AI and no cost: the program runs against the stand-in model
(`scripts/stand-in-model.ts`) with settings folders of its own that allow everything and add an MCP
server of "your own". The stand-in asks for a read outside the folder, a glob, the shell, an edit,
your server's tool and a tool box tool. It prints the tools offered and what each call gave back:
only the tool box's runs. On OpenCode 1.19.6 and Gemini CLI 0.74.1 the others were never offered
("unavailable tool" and "not found in registry"). The oldest versions above are the ones it was
proven on, and a run doesn't start on an older one (`tooOld`): OpenCode 1.0.0 offered the model its
shell, its file tools and your own MCP servers under the same settings.

**What it says, as run events.**

| ACP `session/update` | Run event |
|---|---|
| `agent_message_chunk` | Joined into one `text`, sent once something else happens or the turn ends |
| `agent_message_chunk` starting with "⚠" (agy) | How the turn ended, when nothing comes after it: `plan-limit` when its words say the quota ran out, else `failed`. When Kinora goes on, it was part of the answer. So is the emoji "⚠️", which only Kinora writes. "Model produced invalid output" is agy retrying, and is let pass |
| `tool_call`, `tool_call_update` | `tool` once its input is known, then `tool-end` when it is `completed` or `failed` |
| `usage_update` with a cost in USD | The text so far, then `cost`: a cost past the spending limit ends the run |
| `agent_thought_chunk`, `plan` | Nothing shown; the text so far is sent |
| Anything else | Nothing |

The turn's end comes from `stopReason` in the answer to `session/prompt`: `end_turn` is `done`,
`cancelled` is `stopped`, and `refusal`, `max_tokens` and `max_turn_requests` are `failed`. An
error answer is `failed` with the program's words, or `plan-limit` when it is code 429 or its
words say the quota ran out. A program that ends in the middle of the turn is `failed`, with the
last line it wrote on its error output.

**Stop.** Kinemate sends `session/cancel` and waits at most 300 ms for the turn to end: OpenCode tells
the cost then. After that it ends the program and all it started (`stopProgram`), such as the tool box.

**The next turn.** A chat's next turn goes on from the same session. Kinemate uses
`session/resume` or `session/load`, whichever the program advertises (agy prefers resume, the
others load). `session/load` first plays the whole chat back: Kinemate shows none of it. When
neither works, the shared run starts a fresh session from the chat so far, as for Claude Code.

**Usage and cost.** The tokens come from `usage` in the answer to `session/prompt`. Some programs
count thinking inside the output tokens and some apart: when the parts add up to the total only
with the thinking, Kinemate adds it to the output. Gemini CLI passes on Gemini's own counts (`geminiCounts`): its input
holds the cache reads and its output leaves the thinking out, so Kinemate takes the cache reads out of
the input and adds the thinking to the output. Only OpenCode says a cost, in `usage_update`,
for the whole session: Kinemate takes off what the session cost before. agy and Gemini CLI say no
cost: Kinemate estimates it from the tokens and the price table (see [The spending
limit](#the-spending-limit)), never exact, and 0 for a model with no price there. They tell their
tokens only at the end of the turn, so with a key the estimate can stop a run only after its turn.
OpenCode also says its cost only then, in every turn we recorded: the limit can't stop its turn midway,
and the whole answer still shows.

**Capabilities.**

| | Antigravity | Gemini CLI | OpenCode |
|---|---|---|---|
| Asks before a tool (`permissionPrompts`) | Yes | Yes | Yes |
| Tells a plan's limit (`planLimit`) | Yes, read with `agy usage` | No | No |
| Goes on from a session (`resume`) | Yes, `session/resume` | Yes, `session/load` | Yes, `session/load` |
| Searches the web (`webSearch`) | Yes | Yes | Yes |
| Says the real cost (`exactCost`) | No | No | Yes |
| Pays per run (`paysPerRun`) | No, Yes with a key | No, Yes with a key | Yes |
| Takes a message while it works (`messages`) | With the next answer of a tool | With the next answer of a tool | With the next answer of a tool |

With a saved key, Antigravity tells no plan's limit either (`capabilitiesFor`).

**Antigravity's plan.** `readAntigravityPlan` (`acp/plan-usage.ts`) runs
`agy usage --output-format json`, with no shell and a 30-second limit. An agy older than 1.5.22 has
no `usage` command, so it gets `agy -p /usage --output-format json --print-timeout 20s` instead,
which asks the AI nothing either. agy answers with groups of models, such as "Gemini Models", each
with a weekly and a 5-hour limit and the share still left. Each limit becomes one window: its id
(such as `gemini-5h`), its name from its group and window ("Gemini Models · 5-hour"), the share used
(1 minus what is left) and when it resets. A reset time in 1970 means nothing used the window yet,
so it has none. agy never names the plan. No agy command names the account either, so the email
comes from agy's own sign-in file, `~/.gemini/antigravity-cli/antigravity-oauth-token`, read on this
computer with no network call. Kinemate takes only its `id_token_email` field, checked with Zod as
an email; the tokens beside it are never kept or shown. A missing file, or one with no email, gives
the plan with no email. With `GEMINI_API_KEY` set there is no
plan, and an answer Kinemate can't read (checked with Zod) gives no plan rather than an error.
`test/acp/antigravity-1.5.25-usage.json` is a real answer, with sample numbers. Gemini CLI's quota
needs a private Google service, so Kinemate doesn't read it.

**Checks.** Each program has the same three ticks: **installed** (found, and its version at least
the oldest above), **signed in** (a session starts in an empty folder, with no tools. Signed out,
the program answers with ACP's "auth required" error, or Gemini CLI prints a Google sign-in address
and waits) and **the test question** (one
short turn, "Reply with the single word: ready.", at the lowest effort). Each check's session is
deleted afterwards when the program can (`agy conversations clean`).

**Recording real turns.** Antigravity turns are recorded on the test conveyor with your own agy:

```sh
pnpm --filter @kinemate/ai record:acp -- --program agy --scenario find
pnpm --filter @kinemate/ai record:acp -- --program agy --scenario stop
pnpm --filter @kinemate/ai record:acp -- --program agy --scenario resume
```

`find` finds what moves and prints the score, `stop` stops after Kinora's third tool, and `resume`
asks a second question in the chat `find` made. Each uses your plan like one chat turn. The
recorder keeps everything in `.cache/acp-recordings/<program>/` and writes a cleaned transcript to
`packages/ai/test/acp/<program>-<version>-<scenario>.ndjson`: folders, ids, Kinora's instructions,
your commands and skills and your plan's name are taken out, and long texts are cut (`CLEANING` in
`acp/recording.ts`). `--clean <folder>` writes a recording's transcript again from the frames it
kept. Look at the file by eye before you commit it. `acp/replay.test.ts` plays the three back to the
adapter.

**Tests.** `acp/contract.test.ts` runs the contract for each program, with a fake program playing
`test/acp/contract/<program>-<version>-<case>.ndjson`, of the newest version there is, so a
recording made again on a newer program counts at once (delete the old files before you commit).
`pnpm --filter @kinemate/ai contract:acp`
writes agy's, from its real recordings. OpenCode's and Gemini CLI's are recorded from the real
programs against the stand-in model, with no AI, cost or sign-in:
`pnpm --filter @kinemate/ai contract:acp-stand-in -- --kind opencode|gemini-cli --program <path>`
(`pnpm dlx opencode-ai` or `pnpm dlx @google/gemini-cli` downloads one). Every program opts out
of the contract's permission case, because its own tools are refused without asking; the same file tests that they are, and
that Ask first asks for the tool box's.

## Codex

Kinora can run on your own Codex (`packages/ai/src/codex/`), with your ChatGPT sign-in, an OpenAI
API key, or a model provider you set up in your Codex settings.

**Starting it.** Kinemate starts `codex app-server` itself, never through a shell, in the chat's
own folder. Codex speaks JSON-RPC, one message per line, but with no `jsonrpc` field
(`codex/connection.ts`). Kinemate sends `initialize`, then `initialized`, opens a thread
(`thread/start`) and sends your message (`turn/start`, with the effort you chose). The version comes
from `codex --version`.

**Finding it.** `findCodex` (`codex/checks.ts`) looks at `KINEMATE_CODEX_PATH` (for tests), your
search path, your terminal's search path, and the folders npm, pnpm, Homebrew and `~/.local/bin`
use, as for the ACP programs. On Windows the npm launcher `codex.cmd` becomes the script behind it
(`@openai/codex/bin/codex.js`), started with Node.

**A Codex folder of its own.** Codex never runs with your `~/.codex`. Each chat gets its own
folder, `codex-home` in the folder the chat's runs work in, set as `CODEX_HOME`. It stays for the
whole chat, because Codex keeps its threads there. Before every start, Kinemate writes its
`config.toml` and copies your `auth.json` into it, and nothing else (`codex/home.ts`):

- From your `config.toml` (read with `smol-toml`, pinned exactly): only `model_provider`, `model`
  and the `[model_providers.<id>]` table of the provider you chose. Your MCP servers, profiles,
  hooks, skills and plugins stay out.
- Kinemate's own settings (`SEALED`): no `AGENTS.md` (`project_doc_max_bytes = 0`), no text about
  asking for more rights, live web search, no history of what you typed, no subagents, no skill
  instructions, and Codex's shell, image viewer, apps, plugins, hooks, image making, computer use,
  browser use, goals and memories turned off. The image viewer (`view_image`) would read any
  picture on your disk without asking, because a read-only sandbox still reads everything.

Codex may renew a ChatGPT sign-in during a run. When the run's copy changed and yours is still the
one copied, Stop and the end of a run write the renewed one back to your folder, so your own Codex
stays signed in. While Kinora works on several machines, a run that starts first takes over what the
others renewed, so it never starts with an old sign-in. A sign-in you changed meanwhile is left alone. Kinemate never reads the keys in it
and never logs them.

**Your own provider.** When your Codex settings choose a provider other than OpenAI, such as one a
switcher tool wrote, the run uses it with its model. The AI menu then says "Runs on <host> (from
your Codex settings)", with the host from the provider's `base_url`, or its name. Its key stays
where your settings say: an `env_key` reaches Codex through the environment Kinemate starts it with.

**Kinora's instructions.** They go in `developerInstructions` of `thread/start`. A thread keeps them,
so going on from it sends none.

**Tools.** The tool box goes in the thread's `config` as `mcp_servers.kinemate`: the `.venv` Python
running `-m kinemate_toolbox <run folder>`, with a 60-second start and a tool time as long as a
question may wait, plus 5 minutes. Codex offers MCP tools to the model through its own `exec` tool;
each call shows as an `mcpToolCall` item on the `kinemate` server, which the reader
(`codex/reader.ts`) turns into the tool box's names. `webSearch` items become `web_search`, or
`web_fetch` when they open a page. With these settings the model sees only Codex's `exec`, wait,
clock and question tools. Inside `exec` it finds the tool box, Codex's file edits (`apply_patch`,
which always asks, and Kinemate refuses) and the tool box's MCP resources. It has no shell: a
probe with Codex 0.178.0 found no `exec_command` or `shell` inside `exec`.

**Permissions.** The thread runs with `sandbox: read-only` and `approvalPolicy: on-request`. What
Codex asks gets (`answerCodex` in `codex/run.ts`):

| Codex asks | Kinemate answers |
|---|---|
| `item/commandExecution/requestApproval`, `item/fileChange/requestApproval` (and the older `execCommandApproval`, `applyPatchApproval`) | Refused, without asking you |
| `item/permissions/requestApproval` | No added rights |
| `mcpServer/elicitation/request` for a tool box tool | Without Ask first it never comes (`default_tools_approval_mode = "approve"`). With Ask first (`"prompt"`), the same approval card as on Claude Code; "accept" only for this once, never for the session |
| `mcpServer/elicitation/request` for anything else | Refused |
| `item/tool/requestUserInput` | No answers: Kinora asks you through the tool box's `ask_engineer` |

On Codex, web search runs without asking, even with Ask first on. Codex searches on the model
service's side and only tells Kinemate afterwards, so there is nothing to ask before. Each search
still shows in the chat as a step, with the words it searched for.

**What it says, as run events.**

| Codex notification | Run event |
|---|---|
| `item/agentMessage/delta` | Joined into one `text`, sent once something else happens or the turn ends |
| `item/started`, `item/completed` of a tool item | `tool`, then `tool-end` |
| `thread/tokenUsage/updated` of this turn | The tokens: the last total, less what the thread had before the turn. Cached input is counted apart |
| `error` | Kept: the turn's end may need its words |
| `turn/completed` | How the turn ended: `completed` is `done`, `interrupted` is `stopped`, `failed` is `failed` with Codex's words |
| `account/rateLimits/updated` | The plan's limits, as they are now |

A failed turn whose `codexErrorInfo` is `usageLimitExceeded` (your plan's limit) or a spend limit
ends as `plan-limit`; `unauthorized` says you are not signed in. A Codex that ends in the middle of
the turn is `failed`, with the last line it wrote on its error output.

**Stop.** Kinemate sends `turn/interrupt`, waits at most 1 second for the turn to end, then ends
Codex and all it started (`stopProgram`), such as the tool box.

**The next turn.** It goes on from the same thread with `thread/resume`, in the same Codex folder.
When the thread is gone ("no rollout found"), the shared run starts a fresh thread from the chat so
far. Deleting a chat deletes its thread's file in that folder (`forgetCodexThread`).

**Models.** `model/list`, page by page; only models and efforts Kinemate can name are kept.

**Sign-in and plan limits.** `account/read` says how Codex reaches the AI: a ChatGPT account (with
its email and plan), an API key, a provider of your own that needs no OpenAI sign-in, or signed out.
With a ChatGPT sign-in, `account/rateLimits/read` gives the plan's limits: each window becomes one
`PlanLimit`. A 5-hour (300 minutes) and a weekly (10080 minutes) window get the same ids as Claude's
(`five_hour`, `seven_day`); any other is `codex_<minutes>m` with its length as its name. A limit of
one model has the model's name in front (`codex/plan-usage.ts`). The answer is checked with Zod.

**Capabilities.** They depend on how Codex reaches the AI (`capabilitiesFor`, and
`capabilitiesOf(connection)` in `registry.ts`):

| | ChatGPT sign-in | API key (Codex's own, or saved in Kinemate) | Your own provider |
|---|---|---|---|
| Asks before a tool (`permissionPrompts`) | Yes | Yes | Yes |
| Tells a plan's limit (`planLimit`) | Yes | No | No |
| Goes on from a session (`resume`) | Yes | Yes | Yes |
| Searches the web (`webSearch`) | Yes | Yes | Yes |
| Says the real cost (`exactCost`) | No | No | No |
| Pays per run (`paysPerRun`) | No | Yes | Yes |
| Takes a message while it works (`messages`) | With the next answer of a tool | With the next answer of a tool | With the next answer of a tool |

Codex says no price, so with an API key or your own provider Kinemate estimates it from the
tokens, each time Codex tells them (`thread/tokenUsage/updated`), and the spending limit stops a
run by that estimate (see [The spending limit](#the-spending-limit)).

**Your OpenAI API key.** With a key saved in Kinemate's keychain (`codex-api-key`), a run uses it
instead of Codex's own sign-in: see [Where the key lives](#where-the-key-lives). Your model comes
along only when you chose it for OpenAI.

**Checks.** **Installed** (found, with its `--version`), **signed in** (`account/read` in a
temporary Codex folder made the same way) and **the test question** (one short turn in a thread
Codex doesn't keep, at low effort).

**Known limits.** A sign-in kept in the system keyring (`cli_auth_credentials_store = "keyring"`)
has no `auth.json`, so a run's own folder can't use it. These have not run on a real Codex yet: a
ChatGPT or API key sign-in, real limit windows, web search (also through Kinemate's key provider),
a renewed sign-in, a provider's `env_key` with a real key, and `codex.cmd` on Windows.

**Tests.** No Codex needs to be installed. `codex/contract.test.ts` runs the contract with a fake
program playing `test/codex/contract/codex-<version>-<case>.ndjson`. Those transcripts come from a
real Codex talking to a stand-in model on this computer, so no AI is asked:
`pnpm --filter @kinemate/ai contract:codex -- --program <path to codex>` writes them again
(`scripts/codex-contract-transcripts.ts`, with the stand-in in `scripts/stand-in-model.ts`).
Codex opts out of the permission case, because its own tools are refused without asking;
`codex/run.test.ts` tests that they are, and that Ask first asks for the tool box's. Unit tests
cover the reader, the plan limits, the Codex folder (plain ChatGPT and a provider of your own) and
finding the program. Real turns are recorded with `record:codex`, as for the ACP programs (see
[ai-runs.md](ai-runs.md#real-runs-and-the-score)).

## The spending limit

A run that is paid as it goes stops at your spending limit (`spendingLimitUsd`). When the program
says what a run cost (Claude Code with an API key, OpenCode) that number counts. When it says no
price (Codex, and Gemini CLI or Antigravity with a key), Kinemate estimates it from the tokens with
its own price table, `packages/ai/src/prices.ts`: US dollars per million input, output and
cache-read tokens for the common OpenAI and Gemini models, with the date they were checked
(2026-12-18, and 2027-01-01 for the pro models) and links to the price pages. Cache writes count as input. A name with its service in
front or a dated ending is found by the longest name in the table it starts with. A pro model that is not in the table,
such as `gpt-6-sol-pro`, has no price: it costs far more than the plain one. An estimate is
never exact (`usdExact: false`), and the screens show it with "about".

Claude Code through a gateway of your own says its own estimate at Anthropic's
prices, not the gateway's, and stops at the limit itself (`maxBudgetUsd`). That estimate counts, and
is not exact either. The price table has no Claude models, and needs none for it (`ownEstimate` of
the run).

The run doesn't start only when the program says no price at all, the model is not in the table,
and the limit is on (`startRunWith`). It then says to pick a model Kinemate knows, or to turn the limit off
in Settings › AI. An ACP program that doesn't offer the model chosen keeps its own: when that one
has no price, the run ends the same way before Kinora is asked anything. Check the price pages again when you add a model, and change the date.

Models in the table: OpenAI `gpt-6.3-astra`, `gpt-6.2-astra`, `gpt-6.2-sol`, `gpt-6.1-sol`,
`gpt-6.1-terra`, `gpt-6-astra`, `gpt-6-sol`, `gpt-6-luna`, `gpt-5.6-sol`, `gpt-5.6-terra`,
`gpt-5.6-luna`, `gpt-5.5`, `gpt-5.5-pro`, `gpt-5.4`, `gpt-5.4-pro`, `gpt-5.4-mini`, `gpt-5.4-nano`,
`gpt-5.2`, `gpt-5.2-pro`, `gpt-5.1`, `gpt-4.1` and `gpt-4.1-mini`; Gemini `gemini-4-carbon`, `gemini-4-neon`,
`gemini-4-hydrogen`, `gemini-3.8-flash`, `gemini-3.6-flash`, `gemini-3.5-flash-lite`,
`gemini-3.1-pro` (and `-preview`), `gemini-3.1-flash-lite`, `gemini-3-flash-preview` and
`gemini-2.5-flash-lite`. Gemini 3.6 and 3.8 Flash cost less until the end of 2026: the table holds
their 2027 prices, so the estimate errs high. `gemini-4-argon` and `gemini-3.7-flash`, which agy
offers, have no published price yet.

## Other services through OpenCode

OpenCode reaches many model services: its own, and any provider you set up in OpenCode
(`opencode auth login`, or `provider` in your `opencode.json`). Kinemate keeps that choice:

1. Kinemate starts `opencode acp` with your own environment and settings folders.
   `OPENCODE_CONFIG_CONTENT` adds only Kinemate's permission rules and the `build` agent on top of
   your settings, so your providers, their keys, your sign-ins and your chosen `model` stay.
2. `session/new` answers with OpenCode's choices: its `model` choice lists the models of every
   provider you set up, by `provider/model`, with yours chosen. Kinemate reads them as the model
   list (`modelsOf` in `acp/checks.ts`), so Settings and the chat's model menu show them.
3. The model you pick goes back with `session/set_config_option`; one OpenCode doesn't offer leaves
   its own choice.
4. OpenCode says the cost of each turn when it knows the model's price and context size, so a
   provider of your own is priced as you set it in OpenCode. Its keys stay in OpenCode; Kinemate
   never reads them.

The recorded transcripts prove it: a real OpenCode 1.19.6, with a provider of "your own" pointing at
the stand-in model, offered `stand-in/model` among its choices, had it chosen, and ran the turn on
it under Kinemate's settings (`acp/checks.test.ts`).
