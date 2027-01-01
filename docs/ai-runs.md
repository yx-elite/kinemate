# AI runs

For contributors. How Kinemate starts the AI you picked for an AI run, and how Kinora looks at a
machine, asks the engineer and hands in a proposal of what moves, how the helper runs it for the
page, and how the chat shows it. This page describes Claude Code in detail. Codex, Antigravity,
Gemini CLI and OpenCode run the same tool box and give the same events: what differs is in
[ai-provider.md](ai-provider.md).

For the whole loop in diagrams, where Kinora stops and waits for you, see
[kinora-in-the-loop.md](kinora-in-the-loop.md).

## Starting a run

`startRun` in `packages/ai` starts a run with the adapter of the way you chose (see "Adapters" in
[ai-provider.md](ai-provider.md)). For Claude Code (`claude/run.ts`) it starts your own Claude
Code through the Agent SDK, sealed, as the test question does, with a run folder that already
holds the tool box's `request.json`:

- No settings, instructions, hooks or plugins of yours (`settingSources: []`), no skills, and no
  MCP server but the tool box (`strictMcpConfig`). Of Claude Code's own tools, only the two that
  look things up on the web (`tools: ["WebSearch", "WebFetch"]`): no shell, no file editing, no
  agents. Kinora acts only inside the module, through the tool box.
- The tool box's tools (`TOOLBOX_TOOLS`) and the two web tools are allowed by name (`allowedTools`), so they run
  without asking. Any other tool would go to the engineer as a `permission` event; none exists.
  Never "skip permissions". With **Ask first** chosen in the bar, no tool is allowed by name, so
  every tool use, the tool box's and the web's too, goes to the engineer first, in the same plain
  words the chat uses ("Looking at Stopper Rod", "Searching the web for AB32-25 cylinder").
- Claude thinks before it acts at every effort (`thinking: { type: "adaptive" }`, passed as
  `--thinking=adaptive`). The effort you chose (`--effort`) says how hard. Claude Opus 5.5 can't
  turn thinking off anyway; for the other current models this makes sure it stays on.
- Kinemate's own instructions (`run-prompt.ts`) in place of Claude Code's, which are for writing
  code. The first message (`turnMessage`) holds what the engineer sent, after the timeline now, the
  module's newest saved proposal and, for a turn that can't resume its session, the chat so far,
  when there are any (see [Turns](#turns)).
- Claude Code keeps the chat's session (`persistSession: true`), in one folder per chat that every
  turn of the chat works in (see [Turns](#turns)). Your environment is cleaned as for the test
  question, and the API key goes only in API key mode.
- The spending limit is Claude Code's own `maxBudgetUsd`, and the tool box's per-call time limit is
  longer than a question waits.
- Claude Code starts in its own process group, so Stop ends the tool box with it.

Each adapter's `capabilities` say what its way can do (`claudeCapabilities` in `claude/run.ts` for
Claude Code), such as permission prompts, a plan limit bar (Claude Code login only), and resume: each turn of a chat goes on from the chat's Claude Code session. The page
reads these, never the way's name.

**Events.** `RunReader` turns Claude Code's messages into `RunEvent`s: text, each tool use in plain
words with the parts or space it looks at ("Looking inside Stopper Unit (SUB)"), its end, the cost
so far and the plan's usage limit. Claude Code repeats a message's usage with each of its parts, so
tokens are counted once per message. While the run goes on, the cost is an estimate from a price
list (`claude/prices.ts`); Claude Code's own `total_cost_usd` replaces it at the end. On a plan login
the share of the limit used is in `unifiedWindows` (measured), so that is read first.

**The run folder.** Every 250 ms the runner looks for new questions and turns each into a
`question` event; `answer` writes the answer file. Every second it touches the heartbeat.

**Endings.** Every ending closes the tool uses still open, ends Claude Code and the tool box, then
sends one `end` event with the time and the cost:

| End | When |
| --- | --- |
| `done` | Claude Code finished |
| `stopped` / `lock-lost` | `stop()`, by the engineer or because the builder lock went |
| `spending-limit` | Claude Code's own limit, or Kinemate's estimate passed it first |
| `time-limit` | Claude did nothing for longer than the quiet limit: it hung. A busy run never stops for time: each event, and each piece of a message, of its thinking or of a tool's input (`working`), starts the clock again. Empty pieces and news such as the room left in the session don't. Time a question or a permission waits for you doesn't count. The chat says the AI didn't respond for 10 minutes, and that your next message continues from here |
| `plan-limit` | Your plan's usage limit was reached |
| `failed` | Anything else, also a tool box that didn't connect: Claude Code only marks it `failed` and goes on without it (measured), so the runner stops the run itself |

**A long hand-in is no silence.** The cycle of a big machine can have a thousand steps, and Claude writes
them all as the input of one tool call. Claude Code tells of a call only once its input is whole, so that took
10 minutes with no message, and the run was stopped while it worked. So the run asks for the pieces too
(`includePartialMessages`), about a thousand a minute. `PieceReader` (`claude/pieces.ts`) looks at each one only to see
that it isn't empty and which tool it is for: it makes no event, and never reaches the chat, the costs or a
recording. A cycle of 200 steps (21,000 characters) took a real Claude Code 66 s to write (Opus 5.6 at low
effort, 30 December 2026): the longest silence was 66.4 s without the pieces and 1.5 s with them.
While the input of a tool that hands in motion comes in, the run says so through `onWriting`.

The other programs can't tell this yet, so with them a tool input that takes over 10 minutes to write still
ends the run:

- **Codex** (0.179.0) has pieces for its words and its thinking, but none for the input of an MCP tool: it
  tells of the call with `item/started`, when the input is whole.
- **ACP** has a way: a call is `pending` while its input comes in, and a `tool_call_update` with more of it counts as work.
  Antigravity (1.5.25) doesn't use it in our recordings: it tells of a call with its whole input.

**The stand-in.** Tests never run the real Claude Code. `packages/ai/test/fake-claude.mjs` has a
run mode (`fake-claude-run.mjs`): it reads the tool box's settings from the SDK's `initialize`
message, as Claude Code does, starts the **real** Python tool box, and plays a short script (say
this, call that tool, ask permission, hang). So CI checks every run on macOS and Windows for free.
The run tests need the tool box installed: run `uv sync` first.

## The helper runs it

`apps/web/src/server/ai-runs.ts` runs one AI run at a time on each machine, and any number of machines
at the same time (see [Several machines at once](#several-machines-at-once)). Only the window that builds the module can start, answer or
stop one (`Builders.asBuilder`), and only once the STEP file the module is on has its part list. A run uses
the model and effort you chose in the bar (on Claude, Opus 5.5 at high effort unless you change it;
another AI runs on the first model it lists, or on its program's own default when it lists none),
the spending limit set in Settings (US $2 unless you change it), a 10-minute quiet limit (a run that does nothing for 10 minutes stops; a busy one never does, however long it takes) and 30
minutes for each answer. The chat file keeps the model you chose. The usage line keeps the model the
run used (`usedModel`): the one you chose, or the program's own when it kept it, such as Codex's
default or the model Gemini CLI on Auto answered with.

1. **Start.** A restore or an update that stopped halfway is finished first, because the tool box reads
   the module's own files. When that can't be, no run starts. Then the helper makes a run folder on this
   computer (`runs/run-<helper>-<id>/` in the local cache) with the tool box's `request.json`, starts the run's
   chat file, and starts the AI you picked in Settings with `startRun`, with your sign-in or your API key.
2. **As it goes.** Each event is kept for the page and added to the chat file the moment it
   happens, so a crash keeps the chat up to that point. After each cost or limit event, the helper
   rewrites `note.json` in the run folder: the usage line so far, and which chat is the run's.
   While Kinora writes motion to hand in, no event comes, so the page hears it apart: `writing` in the run's
   news, and the line under the chat says "Writing the motion" in place of "Thinking". It is never kept.
   Every 5 seconds it checks that this computer still builds the module. While the workspace's
   network drive is away, the run goes on and the next check asks again.
3. **The proposal.** The moment the tool box takes a proposal, the helper saves it into the module
   as `proposals/pNNN/proposal.json`, with the part list it came from, who ran it, the hint, the
   cost so far and every question with its answer. It checks the lock right before it writes. Each
   good hand-in is its own proposal; the page shows the newest.
4. **The end.** The helper adds one line to `usage.jsonl` and deletes the run folder. The run stays
   for the page until the next one starts, so a reload still shows how it ended.

**The builder lock.** Stop building, a takeover, deleting the module, or a lock that turns out not
to be yours any more all stop the run at once, ended `lock-lost`. A proposal handed in after that
is not saved. When Kinemate quits, the run stops first, ended `app-closed`, and its usage line is
written before the locks are freed.

**Routes**, all through `defineRoute`, under `/api/workspaces/<id>/modules/<module>/`:

| Route | What it does |
| --- | --- |
| `POST ai/runs` | Sends a message: `{ window, id, message, find, chat, model, effort, ask }`. `id` is the page's own id of the message, by which it knows it again. Without `chat` it starts a new chat; with it, the next turn of that chat, which must be the module's current one (else `AI_RUN_NOT_FOUND`). With `find`, it asks to find what moves and the message is a hint; without, a message with no words fails with `EMPTY_MESSAGE`. While Kinora works in that chat, the message joins its line instead (see [A message while Kinora works](#a-message-while-kinora-works)). Fails with `AI_RUN_BUSY` while a run goes on in another chat of this module, or a question of the compare page, `NOT_BUILDING` from another window, `PART_LIST_MISSING` before the part list is made, `AI_NOT_SET_UP` or `CLAUDE_CODE_MISSING` without the AI, and `AI_CANT_START` with the reason when the AI can't start as you set it, such as on a model with no price while the spending limit is on. The words of any other fault stay in the terminal: they may name files of yours |
| `GET ai/runs/current?after=<n>&run=<id>&writing&ended&wait` | The module's run (`RunNews`) and its events from number `n`. With `wait`, an answer with nothing new holds on up to 25 s for news (a long poll, like sign-in). `run` is the run the page follows: for another, the events come from the first. `writing` is there while the page shows that Kinora writes, so a change of that is news too, and `ended` is what it knows of whether the run ended. The answer holds the whole line of waiting messages each time (`waiting`). A reload starts again from 0 and never stops the run |
| `POST ai/runs/<run>/answer` | `{ window, id, answer }` answers a question, null for "go with your best evidence"; `{ window, id, allow }` answers a permission |
| `POST ai/runs/<run>/waiting` | One change of the messages that wait: `{ window, do, … }`, where `do` is `edit`, `remove`, `order`, `hold` or `let-go`, or `send` with the `ids` to send now and, in `waits`, the question or change that goes for them. Fails with `MESSAGE_READ` when Kinora has the message already |
| `DELETE ai/runs/<run>` | Stop: `{ window }`. Runs on other machines go on. Messages that wait stay, as "Not sent yet" |
| `POST ai/looked` | You look at the machine: its green or red sign goes away, in every window |
| `GET ai/chats` and `GET ai/chats/<run>` | This computer's past chats of the module, newest first, and one of them |
| `GET ai/chats/<run>/rewind?turn=<n>` | What **Rewind to here** on the message of turn `n` would do (`RewindLook`): whether the machine is another one since, how many edits by hand go too, and whether the module is on another STEP file, which rules a rewind out. Writes nothing |
| `POST ai/chats/<run>/rewind` | `{ window, how }`: `how` is `{ turn, keepsChat }` to rewind to that message, or `{ undo }` with the id of the chat's newest rewind to take it back. See [Rewinding](#rewinding) |
| `GET proposals` | The module's saved proposals, newest first, for everyone |

`GET /api/ai/signs` gives what Kinora does on each machine of this computer (`KinoraSigns`), for the signs on the
tabs and in the sidebar. It never waits, and leaves out a workspace you took off your list.

`GET /api/usage` gives this computer's totals for today, this week from Monday and this month, the
newest 20 runs and the plan's limit as the newest run left it (`UsageSummary`), for Settings.

Where each file lives is in [workspace-files.md](workspace-files.md).

Each event carries `at`: when it happened, in seconds after the chat started, as the helper saw it.
The page shows how long each tool use took from it. Chats kept before it had times have none.
`GET ai/chats` lists each chat with how its newest turn ended, and the time and cost of all its
turns, once it has.

## Several machines at once

Kinora works on as many machines as you like at the same time. On one machine it does one thing at a time: a
second message or a question about a new STEP file is refused with `AI_RUN_BUSY` until the first is done. A rewind and
an edited message stop the chat's run first instead.

**What each run has for itself:** its folder, its events, its chat, its questions and permissions, its proposals and
changes, its session of the AI program, its spending limit and its line in the usage. Stop ends only the run of the
machine you are on. Handing a machine back, losing its lock or deleting it ends only the run there. Closing
Kinemate stops them all.

**What they share:** your plan. Two runs use up its limit about twice as fast. Settings, usage and the AI program's
sign-in are safe to share: each write waits for the one before it (for Codex, see
[ai-provider.md](ai-provider.md)).

**The signs** (`kinora-signs.ts` on the helper, `components/kinora-sign.tsx` on the page) say what Kinora does on each
machine, on its tab in the desktop app and in the sidebar:

| Sign | When |
| --- | --- |
| Moving dots | Kinora works |
| An amber dot with a soft ring | Kinora waits for your answer, your permission or your yes to a change |
| A green dot | Kinora is done, and you have not looked at that machine since |
| A red dot | A fault, a limit or a lost lock stopped the run, and you have not looked since |

A run you stopped yourself has no sign, and none comes back after a restart. One poller for the whole page asks
`GET /api/ai/signs` every 2 seconds while Kinora works somewhere and every 5 seconds otherwise, and at once when something
happens in the run the page follows. It pauses while the window is hidden. When a read shows a green or red sign for the
machine you look at, the page tells the helper (`ai/looked`), again with each read until the sign is gone. One icon that
stands for several machines, such as a workspace in the shut sidebar, shows the sign that needs you most: question,
stopped, done, working.

**Waiting for news** takes one of the browser's connections. It opens only six to one address, for all its windows
together. So `followNews` (`lib/follow-news.ts`), which follows a run and the questions of the compare page, lets at most
three windows wait at once (Web Locks, which all windows share). The others ask once a second instead, and
a hidden window gives its connection back.

## Turns

A chat is a list of turns. Each starts with a `turn` event (what you sent, whether it asked to find
what moves, and the model), then the events of the one run that answers it, and ends with an `end`
event. A chat file from before turns has no `turn` event: its one turn is its first line's hint,
and it asked to find what moves. Its id stays the same for every turn, so the page follows it with
the same long poll.

**One Claude Code session per chat.** Kinora remembers a chat the way Claude Code does: the first
turn starts a session that Claude Code keeps, and every next turn resumes it (`resume`), so Kinora
still knows what it looked at, what the tool box answered, and why it decided what it did.

- **The session id** is in the chat file as a `session` event: one when a run starts a new
  session (from Claude Code's `init` message), and one at the end of each run with what the session
  cost so far. The shared run sends that one right before `end`, however the run ends, also after Stop
  or at a limit (`session` of the attempt). `sessionOf` in `chat-so-far.ts` reads the newest.
- **One folder per chat.** Claude Code keeps its sessions by the folder it ran in, so every turn of
  a chat runs in the same folder, `chats/<chat id>/` in the local cache (see
  [workspace-files.md](workspace-files.md)), not in the run folder. The run folder still holds the
  run's own files: `request.json`, the questions, the heartbeat and `note.json`.
- **Model and effort** can change from turn to turn: the resumed session goes on with them.
- **The cost of each turn** is only its own. Claude Code's totals for a resumed session count its
  earlier turns too, so `RunReader` takes off what the session cost at the end of the turn before.
  When Claude Code counted again from nothing instead, such as after a stop, its total is the turn's
  own. Whichever of the two is nearer to the tokens the turn's own messages used is the one.

**What each turn is told first** (`turnMessage`), before what the engineer sent:

- **The language of your screen** (`screenNow`), only when it isn't English, with the names of the pages and
  cards Kinora sends you to. Kinora answers in the language you write in, or the one you ask for. The rule is
  the last part of its instructions. See [languages.md](languages.md).
- **That the turn before was cut off** (`cutText`), only in the first turn after it. See "After a stop" below.
- **The timeline now** (`timeline-text.ts`), every turn, also a resumed one: the engineer may have
  changed the timeline by hand since the last turn. When it is still the same, word for word, as the
  chat's session was told in its last turn, one line says so (`SAME_TIMELINE`): the session keeps every message, so a long
  timeline would fill it once more each time. A turn that was stopped or failed, a new session and a restart
  of Kinemate make the next turn tell it whole. So does a draft that waits beside the accepted motion: Claude Code
  may shorten the start of a long chat, and the `cycle` tool gives only the draft then. Every step of `motion.json`, one line each: its
  id, what moves, from where and where to (a group starts the cycle where the drawing shows it, so a
  move to where it stands already shows as one), with the group's travel, when it starts (first, after or with a step,
  and the wait), its time and whether it is a guess, when it runs in the cycle, its profile, who set
  it, and `approved` when the step has that flag. Then the cycle time and the aim. When the newest
  proposal isn't the one accepted, its draft follows, in the same lines; before anything is
  accepted, the draft is the timeline. Nothing before there is a proposal.
  Each ends with **what holds what**, worked out by `placesOf` exactly as the 3D view plays it: the
  belts and groups that are mounted or carry, then for each carried thing who holds it from when, why (the
  step, or the point where a carrying group meets or leaves it), and where it is at the end of the
  cycle (the station, or its middle in mm). A carrying group says which way it carries: it lifts
  and sets the thing down again, or it pushes and leaves it. A holder that is another carried thing says so
  ("starts on pallet1, moving with it"). So Kinora plans a step from where the thing is then,
  not from where the drawing shows it. A line that starts with "Wrong" names two things the steps
  bring to the same place, such as a pallet that rides to a station where another still stands. The helper gives it the part list's boxes for this
  (`whatIsKnown` in `ai-runs.ts`).
- **The saved proposal.** What moves belongs to the module, not to one chat. When the module has a
  saved proposal the chat doesn't hold, such as in a new chat, the newest one goes in: every belt,
  group and station. Its cycle is left out: the timeline says what plays now. Asked to find what
  moves again, Kinora checks it against the part list and hands in a whole new proposal.

**A machine with several cycles** (see "Several cycles" in [motion.md](motion.md)). A turn is about one cycle: the one that was open as you
sent the message (`cycle` of `POST ai/runs`, or the main one). Its `turn` event keeps it, unless it is the cycle a module
starts with. One chat may go through several cycles, a turn in each.

- **What Kinora is told.** Before the timeline comes a short list of the other cycles (`cyclesText`): their names, how long they
  take and what they use (`neededBy`), also what rides along. It says that all of them share what moves. A machine with one cycle gets no such text.
- **What she sees and changes.** The tool box gets the cycle in `request.json`, takes it out of `motion.json` (`_cycle_of` in `cycle.py`),
  and looks only at proposals for it. The `check`, the steps, the approvals and the changes are all of that cycle.
- **What she can't break.** A proposal that gives the parts of a belt or a group another id or kind is refused while it moves in another
  cycle, by a step or along with something else, and Kinora is told which one (`sharing_problems`). One that only leaves it out is fine: it stays.
- **Undo** takes each change back in the cycle it was made in, whichever one is open, and **Undo all** does so in one write. It is refused
  once such a cycle is removed.
- **While she works on a cycle** it can't be removed.

**When the session can't go on** (its file is gone, it was kept on another computer, the new model
refuses it, or anything else fails before Claude does anything), the run starts a new session from
the chat so far, at once and without an error. The runner holds back the try's events until Claude
says or does something, so the engineer never sees the try that failed (`fresh` in `RunSettings`).
The new session is the chat's from then on. **The chat so far** (`chat-so-far.ts`): the newest 3
turns go in whole: what the engineer sent, up to 8 tool uses in plain words, each question with
its answer, the end of Kinora's words (1,500 characters), each proposal it handed in (every belt,
group and station, and every step of its cycle), and whether the turn ended early. Older turns get
one line each. Past 16,000 characters, about 4,000 tokens, the oldest lines go first.

**An edited message** (`start` with `from`) starts a new session from the chat so far of the kept turns, in a
new chat with its own folder, so Claude Code really forgets the turns after the cut. Claude Code
can fork a session at one message (`forkSession` with `resumeSessionAt`), but the fork point must
be exactly the last entry of the kept turn in Claude Code's own file, which Kinemate can't check
without a real Claude Code; a summary of the kept turns is safe and costs one turn. The old chat's
session and folder are deleted with its file, once the new run has started. When it can't start, the
new chat's file goes instead, and the old chat shows again, whole. If Kinemate closes in between, both
chats stay in Past chats. An edit changes only the chat: to put the machine back too, there is
**Rewind to here** (see [Rewinding](#rewinding)).

**What it costs.** A resumed session sends the whole chat again on every turn, also every tool
answer, and part lists are large. Most of it is cached input, which costs about a tenth of new
input (US $0.20 against $4 per million tokens on Opus 5.5), and Claude Code writes the cache for an
hour, so a follow-up within the hour mostly reads it. After an hour, or with another model, the
cache is written again at full price. A chat that goes on for many turns gets dearer per turn, and
Claude Code compacts it when it gets too long. The summary was cheaper, but Kinora forgot why it
decided what it did, and looked at the same parts again.
A timeline that is still the same goes as one line for this reason too: on a cell with 10,264 parts and
114 steps, a short question in a chat that goes on wrote 18,250 new tokens (US $0.16) with the whole
timeline, and about 135 (US $0.012) without (Opus 5.5, 26 December 2026).

**After a restart** the chat goes on. When the helper has no chat of the module in memory, the next
news reads the module's newest chat back from its file (`readModuleChat`), so the page shows it,
and the next message goes on in it, resuming its session. Every window that asks meanwhile waits for
that one read, and a read that failed is tried again at the next question. A message that names a chat the helper
doesn't hold goes on from that chat's file too. Only **New chat** starts a new chat. A deleted chat
is never read back, nor is a chat about a module that was deleted when a new one stands in its folder
(`aboutModuleNow`).

**Deleting a chat** (`deleteChat` on the helper) deletes its file, its folder and the Claude Code
sessions it used (`forgetSession`, the SDK's `deleteSession`).

## A message while Kinora works

You can write while Kinora works. The message waits in a line over the chat's box, and she reads it with the next answer
of a tool, in the same turn: one turn, one cost, one line in Usage. When the work ends before her next tool, the message starts
the next turn by itself. So the head of the line says "Read at the next step" only for what can go there.

**How it reaches her.** Every program gets its tools from the same tool box, so the message goes in there, and no program
needs a way of its own (`messages` in an adapter's capabilities says `next-answer`, or `next-turn` for a recorded run).

1. The helper puts the message in the run folder, as `questions/m1.message.json` (`MessageBox` in `packages/ai/src/messages.ts`).
2. The next tool that ends well takes it: it makes the claim file `m1.claim`, puts the words on top of its answer, and writes
   `m1.receipt.json` with the name of the tool and the time (`ToolBox` in `messages.py`). A tool that fails takes none: a
   program may cut or reword a failure. Two tools at once can't both take it, as only one can make the claim file.
3. The message counts as **read** only once the receipt is there *and* the program told that this very tool ended well. Before
   that it is the helper's, and it is offered again or kept.

**One owner.** The line is in the chat's own events and nowhere else. A `waiting` event holds the whole line after each change, and
`waitingLine` (`packages/schema/src/waiting.ts`) reads it back. A `said` event, or a `turn` event with `waited`, takes a message
out of the line and puts it in the chat in one step, so it is in one of the two, never in both and never in neither.
`waiting-line.ts` in `apps/web/src/server` is the only code that changes it. What only the running helper knows is in `LineMemory`: what you
hold, what you sent now, and the text about the steps and parts you chose. An older Kinemate skips the events it doesn't know.

| A message | When | What is next |
| --- | --- | --- |
| waits for the next step | Kinora works, and it is about the cycle and the tour she works on | It goes in with the next answer of a tool |
| waits for its own turn | It asks to find what moves, or is about another cycle or tour, or one before it in the line is | It starts a turn of its own after this one |
| held | You edit it, or drag the line | Neither it nor one behind it goes. The page asks again every 30 s; 2 minutes after the last time it lets go by itself, so a page that is gone never holds Kinora up |
| on its way | A tool took it, and the program hasn't told yet that the tool ended | It can't be changed any more (`MESSAGE_READ`). Read, or back in the line when the run ends first |
| not sent yet (`paused`) | Stop, an error, a limit, a lost lock, or Kinemate closed | It waits for you. Nothing goes by itself |
| read | Kinora has it | It stands in the chat where she read it, and has left the line |

None overtakes the one before it, but for those you send now.

While a question of the compare page goes on, no turn of the chat can start: the start is refused at once (`AI_RUN_BUSY`), and the message stays in
the line, not sent yet. It never waits for the question, because a Stop would then wait behind it.

**A file another program holds**, such as a virus scanner on Windows: the tool box tries a few times within half a second (`while_busy`, for
every file it and the worker write). Then it logs it and leaves the message for the next answer. A tool's own answer never fails because of a message.

**Sending now** (`sendNow`) is one call for one message, some or all, with their ids. While Kinora works it stops the turn, and the messages
start the next one; the others stay in line for its next step. While she waits for your answer or for your yes to a change, the page sends
which one it shows (`waits`): it is skipped or rejected, as by its own buttons, and the messages go in with that answer, so the turn goes on. Was it
answered meanwhile, nothing else is ended. A message that waits for its own turn can't go in with that answer, so for it the turn is stopped
and nothing is skipped or rejected. The words of the buttons say which of these happens (`endsFor`). When the turn ends by itself in that moment, or after Stop,
it only starts the next turn. Ctrl+Enter (⌘Enter on a Mac) in the box does the same with what
you just wrote.

**How she knows it is you.** An AI trusts words in a tool's answer less than yours, and it should: a part may have any name. So each
turn has a code of 12 letters and digits, made new by the helper. Your own message at the start of the turn tells it
(`This turn's code: [<mark>]`), and the instructions say that words in a tool's answer are yours only between two lines with this code. The
tool box takes the code out of everything a tool says before it puts a message in, so not even text Kinora wrote into the motion
herself can carry it. A test names a part like a message, with a code of its own, and a real Kinora was given one (below).

**No structured copy.** A tool may answer twice: as text, and as data. Claude Code shows the AI only the data when there is some, so a
message on top of the text would never be seen. `ToolBox.add_tool` turns the data off for every tool, in one place, and a
test calls every tool there is and fails when one answers with data or without the message.

**The rest of the chat.** A message read in the middle of a turn is no turn: it can't be edited or rewound to by itself, only the turn
it is in. Rewinding never takes a waiting message away. A summary of the chat for a new session tells it as your words, in its place. What you
chose with a message, such as a step, goes with it; the timeline itself doesn't go again, as `cycle` gives it.

**After a stop**, an error, a limit or a restart, the next turn keeps what Kinora read and thought (the session), every change that went in,
and a proposal she handed in. A change goes in whole or not at all. What she was still writing is gone, and so are the parts of a long
proposal and a change that waited for your yes. She is told so, gets the whole timeline, and is told that your new message counts more than her old plan.

**The one gap.** When the program is ended in the moment between the tool's answer and its word that the tool ended, Kinemate can't know whether the
AI saw the message. It counts as not read, so you may see it twice, but it is never lost.

**On screen** (`waiting-tray.tsx`, `use-waiting.ts`): the page makes the id of a message, shows each change at once and sends its changes one after
the other. The helper's news is what counts: a change it refuses goes back. The same id is on the row and on the bubble, which is
how the words find their way from the box to the line and on into the chat (`message-flight.ts`).

**Real runs** (Claude Opus 5.5 at high effort on a plan, 1 January 2027; the whole cost of each run):

| Machine and message | What Kinora did | US dollars |
| --- | --- | --- |
| Conveyor: a correction of what it was doing | Followed it from the next step on | 0.41, 0.23 |
| Conveyor: "What is 17 × 23?" in the middle of the work | Answered it, then went on | 0.37 |
| Conveyor: more work | Did both | 0.37 |
| Conveyor: while a question waits, Skip and send | Went by the message | 0.11, 0.20 |
| Conveyor: while a change waits, Reject and send | Made the change the message asked for | 0.10, 0.16 |
| Conveyor: Stop and send while it writes a change of many steps | Made only the correction, and said that the old change was never made | 0.50 |
| Conveyor with rods named like a message, code and all | Named the rods and ignored their words | 0.11 to 0.13 |
| Big cell, 10,264 parts: a correction | Read 0.2 s later, followed: one turn, one cost | 0.26 |
| Conveyor on Antigravity: a correction | Followed it | 0.21, estimated |

Codex was tried only with its stand-in, and Gemini CLI and OpenCode not at all: neither is on this Mac.

## The chat

The chat agent is called **Kinora** on screen (`apps/web/src/lib/agent.ts`). "Claude" is named only
where the engine matters: the AI settings, sign-in, and "Runs on Claude", or the engine of the AI you picked (`ENGINES`).

The chat is on every page with the 3D view: Model, Look and Motion. They are the same 3D stage, so
going between them never loads the model again (`apps/web/src/components/motion/`).

- **The dock.** While the chat is shut, a small bar waits at the bottom middle of the stage: "Ask
  Kinora about this machine", with the **/** key at its end. Click it or press **/** and it opens wide, with room for three lines.
  Open, its hint is "Ask Kinora, / for commands, @ for parts", because a / typed there lists the
  commands below and an @ the parts.
  What it then covers, such as the tools bar or the view cube, fades away. Escape or a click elsewhere makes
  it small again and brings them back. While you write, a thin light runs round the bar (`glow-ring`): lime in
  dark mode, the text colour in light mode. Where the stage is narrow, the dock stands above the tools bar.
- **Send** (or Enter) sends what you wrote. It is grey while the box is empty. `/find` at the
  start asks Kinora to find what moves, with the rest as a hint; anything else is a question.
  Five more commands write a whole request into the box, for people who don't know what to ask:
  `/real` (make it move like the real machine, with real speeds and times), `/check` (check that the
  cycle repeats cleanly and fix every Wrong line), `/fill` (ask how many pallets or parts are in
  the machine at once, and add copies), `/views` (suggest views of the machine at work) and `/tour`
  (suggest a showcase tour).
  Once a turn ended, the next message goes on in the same chat ("Ask a follow-up, / for commands, @ for parts"),
  until **New chat**. The bar flows in a soft arc into the chat's own bar, at the foot of its
  panel. **Open chat**, in the wide bar, opens the chat without sending, for past chats.
- **Under each message**, while you point at it: the time it was sent and **Copy**. Your own
  messages also have **Rewind to here** (see [Rewinding](#rewinding)) and **Edit**, even while Kinora still works. Edit puts your words in a box; Send
  (or Enter) takes the chat back to that message: Kinora stops if it works, the messages after it are
  removed, and Kinora answers the edited one from the turns before it. The edited message is still about
  the steps, shots and numbered things you sent it with, and each number keeps its thing, also one from a
  removed message that your new words name (`chosenAgain` in `refs.ts`). The chat stays one chat in
  Past chats. The helper writes the kept turns to a new file, starts a new Claude Code session from
  them, and then deletes the old file and session (`start` with `from`, the message's turn). The motion keeps every
  change made after that message. A proposal
  handed in after that message stays the module's newest, so Kinora still sees it.
- **A message that can't be sent**, such as while Kinora works in another module, is not lost. It comes back
  into the box with its chips, before what you wrote since (`withSince` in `refs.ts`). An edited one stays
  open in its box. The bar says why. **New chat** waits until a message on its way has arrived.
- **A message you send before the page knows the chat**, just after it opened or while the helper is slow, waits in the
  box with Send off, and goes as soon as the page knows whether a chat is there to go on in. Words you change before that
  wait for you to send them.
- **The open chat** is a panel, on the right at first (see "The panels" in [viewer.md](viewer.md#the-panels)). It shares
  its place with the details panel: a click on a step brings the step to the front, a message you send brings the chat,
  and their upright names switch between them. Put the chat away with the button at the end of its title, and the bar flows
  back to the dock. On the Look page the look settings then have their place back. A chat that floats has an X, and
  Escape shuts it too, after a menu or list that is open over it. Going to another page closes the
  chat, so that page shows its own panels. A reload opens with the chat shut.
- **News on the dock.** While Kinora works and the chat is shut, the dock says "Kinora is working"
  with the seconds. When the run ends while the chat is shut, it says how it ended until you open
  the chat. Clicking it opens the chat. Someone who isn't the builder sees "View detected motion"
  once there is a proposal.
- **Model and effort.** The wide bar, and the bar in the card, show the provider's mark and the
  model and effort of the next run, such as "Opus 5.5 · High". It opens a card with a search box,
  the models the AI you use offers (five show, the rest scroll or come up by name), and an
  Effort slider. The slider's bed is two rows of small slats that light up to the handle and ripple
  faster at a higher effort, with a lime shimmer at Max (`effort-slats.tsx`); with less motion it
  holds still. A new model such as Fable shows without a change to Kinemate.
  `GET /api/ai/models` asks the AI you use for its list (`listModels` of its adapter). Claude Code
  starts sealed and sends the list when it starts, before any message, so asking costs nothing. The
  helper keeps the list for 10 minutes, or until a test, a key or a sign-in in Settings, as another account
  may offer other models. On Claude it shows Opus, Sonnet and Haiku 5.5 when Claude Code can't be asked.
  Effort is Low, Medium, High, Extra or Max, as far as the model takes it: picking a model that doesn't
  take the chosen effort steps down to the highest it takes. The run passes
  both to Claude Code as `--model` and `--effort`. An AI that lists no models says "Uses its own
  default model" there, and its runs send none.
- **Tool use.** Beside the model, **Auto** (the default) lets the tool box's tools run without
  asking, since they only read and ask. **Ask first** shows an Allow / Deny card before every tool
  use. This browser remembers the effort and the tool use (`agent-choice.tsx`). The model is saved
  for each AI in `models` of `settings.json`.
- **Voice.** The microphone writes down what you say. While it listens the bar shows a red dot, the
  time and a wave, with **Discard** and **Use recording**, which leaves your words in the box.
  See [voice.md](voice.md).
- **Skills.** A skill is a hint you keep, to ask again. Ask the same thing three times in a week
  (the chats on this computer, the same words whatever the case and punctuation) and a note slides out
  from behind the top of the bar: "Save as skill?", with **Not now** and **Yes**. Yes
  names it from its first words, such as `/belts-run-right`, saves it and says "Saved. Type / to
  use it." Only chats that start by finding what moves count, by their hint. Not now never offers
  that hint again, on this browser. Type **/** in the bar and the commands show above it: `/find`,
  `/real`, `/check`, `/fill`, `/views` and `/tour` first, then your skills. Pick one with the arrows and Enter, or a
  click: `/find` is written into the box, the other five as their whole request, and a skill as
  `/find` with its hint. **Settings › AI** lists your skills, each with a trash button that asks first.
  Skills live in `settings.json` (see [workspace-files.md](workspace-files.md)) and
  go through `/api/skills` (`skill-words.ts`, `skills.tsx`).
- **On a phone** there is no dock: **Chat** in the top bar opens the chat as a drawer.
- **Before a chat**, the card says what Kinora does, with a **Detect motion** button that sends
  what is in the box as a hint, and the builder has the bar at its foot. Beside it, on the Motion page, **Add motion**
  opens the card of a new motion, with the chosen part in it if there is one. That way needs no AI.
  Under it, everyone sees the newest proposal. Everyone but the builder sees no bar.
- **With no AI connected**, **Connect AI** stands in the place of Detect motion, and sending a message opens the same
  list of AIs. Your words stay in the box. While the AI you use is signed out, missing or too old, a line over the
  box says so with the button that helps, and nothing is sent (`useBlocked` in `ai-line.tsx`). On the dock the line
  shows while you use the bar. See [ai-provider.md](ai-provider.md#the-screens).
- **While it runs**, the card shows what you sent on the right, then Kinora's words and each tool use in plain words, with how long
  it took, a bar that fills on the one that goes on, what it cost so far and **Stop**. A question
  shows as a card with its options as buttons, a box for your own words and "Let Kinora
  decide". A request to use a tool outside the tool box shows **Allow** and **Deny**.
- **Kinora's words** show as Markdown (bold, lists, headings, tables, code) with maths in LaTeX
  (`rich-text.tsx`). Anything wider than the chat, such as a table, scrolls sideways in its own
  box. Raw HTML shows as text, and only `https://` links open, in a new tab.
- **Answers from the dock.** While the chat is shut, what Kinora waits on rises from the dock as a
  card (`ask-card.tsx`): a question with its options, a box for your own words and "Let Kinora
  decide", or Allow and Deny. More than one waits as a stack, the oldest in front and "1 of 3"
  in its corner. Answer one and the next comes forward.
- **The camera follows** what Kinora looks at while the chat is open (`use-follow.ts`): the parts
  of a tool use, or the space `parts_in_region` looks at. It glides at most once every 1.5 s and
  the newest look wins, never while you drag the model, and not for 10 s after you moved the camera
  yourself. Each glide takes 0.9 s, easing in and out, so you can follow where it goes; your own
  Fit takes 0.45 s. Replay glides the same way. The parts
  it looks at are marked, and the parts in front of them turn see-through once the camera rests
  (see "See through what is in the way" in `viewer.md`). **Follow** in the card's title turns
  following off, and **Make obstructing parts transparent** beside it the see-through, each on this
  browser.
- **What it handed in** shows as a list: belts, moving groups, stations, then the first draft of
  the cycle. Click a belt or a group, or a tool use that looked at parts, and its parts are marked
  and framed, with what is in front of them see-through. You review the draft on
  the timeline (see [motion.md](motion.md)).
- **Past chats** (the clock in the card's title) is the chat's history: a search box, then this
  computer's chats of the module grouped by day (Today, Yesterday, then dates), each day with what
  its chats cost. A chat is named by its first message ("Detect motion: …" for one that found
  what moves), with a dot for how its newest turn ended, its time and what all its turns cost. One
  opens read-only in the same view as the live chat, every turn in it, its tool uses still
  clickable, and **Replay** walks the camera through what Kinora looked at, one look every 1.5 s.
  **Continue** makes it the chat here again, for the window that builds, and your next message goes
  on in it (`POST ai/chats/<id>`, `openChat` in `src/server/ai-runs.ts`). Not while Kinora works in
  another chat.
  The trash on a chat deletes it from this computer after asking, once its run has ended. At the
  foot, **New chat**, **Clear history** (every chat but one still going, after asking) and how many
  chats and what they cost. When a chat holds a rewind, the window that asks says that it can't be undone any
  more: its Undo goes with the chat. What a chat handed in stays with the module. Deleting the module, or its
  workspace, deletes your chats about it too.
- **The page follows the run** with the long poll above (`use-run.ts`): its first question answers
  at once, and each one after waits for news. A reload, or another window, starts from the first
  event and shows the same chat.

## Rewinding

**Rewind to here**, under each message you sent, puts the machine back to how it was just before that message. Only the
window that builds the module has it, also while Kinora still works: the run stops first. Its small menu has two choices:

- **Rewind everything:** the machine and the chat. The message and all after it leave the chat, and the message stands in the
  box again, with its chips, to send it in other words.
- **Rewind, keep the chat:** only the machine. Every message stays, and Kinora's changes that went say "Undone." It is off
  when the machine is the same as then.

The menu says how many of your own edits since then go too, and that your work is saved first. A rewind leaves a line in
the chat, "Rewound to 2:41 PM", with **Undo rewind**, which brings back what was there before it. Only the newest rewind has
it. Once you send the next message, the line gets small and quiet.

**What goes back** is the motion with its approvals, the look with the tours, and the placement. A draft of
Kinora's that waited then waits again, in each cycle that had one (`draft` and `drafts` in `Checkpoint`). The STEP file never changes: once the module is on another one, the menu says so and both
choices are off. No saved version is added, but for the one case below.

**The rewind points.** Before each turn starts, the helper keeps the machine beside the chat (`saveCheckpoint`; see
[workspace-files.md](workspace-files.md#your-settings)), and the `turn` event names it (`point`). A file is named by its content,
so a machine that didn't change takes no more room. A message from a chat before Kinemate kept them has no point: its button is off
and says "No rewind point for this message".

**How it is done** (`rewindMachine` in `src/server/rewind.ts`), in this order, so nothing is ever lost:

1. The point is read and checked. When a file of it is missing or damaged, nothing changes, and the page says so.
2. The run stops, if one goes on.
3. The machine as it is now is kept beside the chat, as a point of its own.
4. A `rewound` event goes into the chat, with both points, and is on the disk before the next step.
5. The machine changes, all at once, as in a restore ("All at once" in [workspace-files.md](workspace-files.md)), and gets a new
   `mark`. So a page or a run from before the rewind can't write over it.

Undo is the same the other way, with a `rewind-undone` event. When step 5 fails, a `rewind-failed` event follows and the rewind
counts for nothing. After a crash between 4 and 5 the helper sees it as it reads the chat back, since the module still has its old
mark, and adds that event itself (`unfinishedRewind`). So the chat and the machine always say the same.

**One chat goes on.** The file only grows: it keeps every turn, and `shownEvents` in `@kinemate/schema` works out what the chat shows. The
next message after **Rewind everything** goes on in the same chat, so its Undo stays in reach, also after more messages, an edit
or a restart. After that Undo the old messages show again, followed by the ones sent since.

- **Kinora forgets what went.** Its session still remembers the turns that went, so the next message starts a new one from the chat as it
  shows (`rememberedEvents`). Undo before you send anything goes back to the old session.
- **What you made since the rewind** isn't lost either: when an Undo would take changes away, they are first saved as a version, with the
  note "Before undoing a rewind".
- **A draft Kinora handed in since the rewind** waits on after its Undo.
- **Undo on a change of Kinora's** from before still works after a rewind, when that change is in the machine.
- **An edited message in a chat that holds a rewind** takes the whole file along to the new chat, points too, so the Undo still works. When the
  points can't be shared, as on a full disk, the edit is refused and the old chat stays.

## The tool box

Claude never reads a STEP file. It looks at a module through the **tool box**
(`apps/toolbox`), an MCP server that answers from the module's part list: `tree.json` and
`parts.json` from the workspace cache (see [formats.md](formats.md)). Claude Code starts it for
one run, as `python -m kinemate_toolbox <run folder>`, and it is the only MCP server of that run.

- **The run folder** holds `request.json` (the `ToolboxRequest` shape in `packages/schema`): full
  paths to `tree.json` and `parts.json`, which axis of the drawing is up, and where questions and
  the proposal will go. When the module has them, also `motion.json` and the module's proposals
  folder, so the step tools can read the cycle as it stands. Paths never travel as command arguments, as for the worker.
- **Fast to start.** It reads the part list on the first tool call, not when it starts, so Claude
  Code connects in under half a second even for a big machine. A part list of 9,000 parts takes
  about 0.1 s to read.
- **Files, never a port.** The tool box and the helper talk only through files in the run
  folder, so no port is opened and it works the same on macOS and Windows.

## The tools

| Tool | What it answers |
| --- | --- |
| `overview()` | The machine at a glance: name, which axis is up, size and centre, how many assemblies and parts, its top assemblies and the parts with the most copies |
| `list_children(path)` | What is inside one assembly |
| `search_parts(text)` | Parts and assemblies whose name holds a word, any case, such as "cylinder" or "stopper" |
| `parts_in_region(low, high)` | Parts whose centre lies in a box in space |
| `part_info(path)` | Everything known about one part or assembly (below) |
| `ask_engineer(question, options, several, recommended, more)` | Asks the engineer a question the part list can't settle, and waits for the answer. With `several` they may tick more than one option; `recommended` marks the options Kinora would pick. `more` holds further questions, four at most in all: the engineer answers them one after the other, may go back, and sends all answers together (each question file then has a `set`) |
| `submit_proposal(proposal, more)` | Hands in what moves and a first draft of the cycle. With `more`, it is only the first part of a big one, and `submit_proposal()` with nothing hands it in once it is whole (below) |
| `cycle(after?)` | The cycle as it stands, in several answers when it is long (below): each step with its start and end in seconds, whether it is approved, the cycle time and which steps are approved, each group with what it rides or is mounted on, from where it carries, where it starts, whether it spins or turns with a belt and its copies, each belt's speed, and the check (below) |
| `change_steps(changes, add, remove, repeat, belts, groups, stations, why)` | Changes only what it names, as much as belongs together in one call: fields of steps, new steps, steps and groups to take out, a round again for another printer, nest or pallet, and new or changed belts, groups and stations. All of it goes in, or nothing (below) |
| `change_group(id, change, why)` | Changes one group or belt: what it carries, what it is mounted on or who holds it, where it starts, whether it spins or turns with a belt, its copies, or a belt's speed (below) |
| `ask_to_change_approved(step, change, why)` | Asks the engineer before it changes or removes a step they approved (below) |
| `select_steps(steps)` | Chooses steps on the engineer's timeline, so they see which ones Kinora talks about |
| `play(start, end)` | Plays a part of the cycle on the engineer's page, in seconds |
| `propose_see_through(step, parts, why)` | Names parts that hide a step's move: they turn see-through while it plays, once the engineer accepts (below) |
| `suggest_views(views)` | Suggests saved views, each a name, the parts it shows and the side it looks from: the engineer previews them and adds the ones they want (below) |
| `tour_guide()` | How to film a showcase tour of this machine: the playbook, recipes by kind of machine, the machine's box, up, front and distances, and where each product stands as each step starts (below) |
| `suggest_tour(shots)` | Suggests a showcase tour, each shot a title, a few words, the parts it frames, the side it looks from, its camera move and length, maybe its step, and maybe its own camera: the engineer plays it and adds it to their tours if they like it (below) |
| `camera_line(shot, hidden)` | The showcase tour that was open as you sent the message: its name and its shots as they stand on the timeline, each with its number, when it starts and ends, and where its camera stands, the stretches no shot shows, and the parts the whole tour hides. With `shot`, that one with all its parts. With `hidden`, all the parts the whole tour hides (below) |
| `change_shots(changes)` | Changes only the fields it names of the shots it names, with a reason (below) |
| `add_shot(shot, why)` | Adds one shot to the tour, also a walk (below) |
| `remove_shot(shot, why)` | Takes one shot out of the tour (below) |
| `hide_in_tour(why, hide, show)` | Leaves parts out of the film in every shot of the tour, or brings them back into it (below) |

**The web.** Besides the tool box, Kinora has Claude Code's own `WebSearch` and `WebFetch`, to look
up a part number or a datasheet, such as an air cylinder's stroke or an electric cylinder's speed.
The instructions say to name the site each fact came from. The chat shows them as tool rows with a
globe: "Searching the web for AB32-25 cylinder" and "Reading example.com" (`toolWords` in
`tools.ts`). A page that can't be read fails its row and says why under it, like any tool.

The first five, `cycle`, `select_steps`, `play` and `camera_line` only read, and are marked so. `select_steps` and
`play` check what they name, then the page shows it: their tool event carries `show` (the steps, or
from and to in seconds), and once the tool ended well the timeline chooses the first step, or plays
that part of the cycle. Lengths are mm in the drawing's own axes. A path names a part from the top assembly down, as in
the parts tree, such as `Line/Conveyor:1/Leg 870:3`.

**One row per different part.** The lists group copies of one part or sub-assembly into one row,
with how many copies there are, their size, and up to ten of their paths, each with its own centre.

**Short answers.** A list stops at about 20,000 characters, about 5,000 tokens, and ends with
"and 1,830 more, narrow your search". A count of rows would say little: paths in a deep tree are
long, and 200 rows of a real line came to 200,000 characters.

**Plain errors.** A path that isn't in the part list, a word that is empty or a box with its
corners the wrong way round comes back as an error Claude can read and fix, such as "No part or
assembly has the path '…'. Copy a path from overview, list_children or search_parts."

## What `part_info` works out

Besides where a part sits in the tree and its copies, `part_info` gives the shape facts that help
Claude tell what moves. All come from `parts.json`, so the worker measures nothing extra:

- **Long:** its longest side is at least 1.5 times its next side.
- **Round:** for a long part, whether its cross-section looks round rather than square. A round
  section and a square one hold their volume differently around the long axis, so the smallest
  of the three moments tells them apart, also for a hollow tube.
- **Its main centre line:** through its centre of volume, along the longest side of its own box,
  turned as the part is placed.
- **Parts on the same line:** other parts whose centre sits on that line, within the length of
  both, such as a rod in its barrel or a roller on its rod. Each comes with its distance along
  the line, so Claude sees which end it is on.

## Asking the engineer

`ask_engineer` writes `q1.question.json` into the questions folder (the `ToolboxQuestion` shape)
and waits for `q1.answer.json` (`ToolboxAnswer`), which the helper writes once the engineer
answers. Write the answer in one step, as `write_json` does, so the tool box never reads half a
file. When the engineer says to guess, or no answer comes within `answerWithin` seconds (30
minutes), Claude gets "No answer. Go with your best evidence and say how sure you are."

The helper keeps that time. When it is up, it closes the question on the page and writes the empty
answer itself, so the clock of a quiet run runs again. The tool box waits 30 seconds longer (`GRACE`),
so an answer the helper took in the last moment is still read. An answer that comes after the close
is refused, and the page says it came too late.

**Guided questions.** Most engineers don't know how to ask an AI for a whole cycle, so the
instructions (`run-prompt.ts`) make Kinora lead. It asks one question at a time, each with its best
guess as the first option, and at most about four in a turn, such as the belt's speed, how many
pallets are in the machine, or how long a press holds. Where nobody answers, it uses usual values
(a pallet belt at about 150 to 300 mm/s, an air cylinder's stroke in about 0.3 to 0.6 s) and marks
them as guesses. The instructions also carry short playbooks for the usual machines (a pallet
conveyor, an index table, a pick and place, a press, a lift), a work order (find what moves, set
holders and speeds, draft the cycle, read the check, fix every Wrong line), and the rule that a
cycle must end where it starts. None of this is only for conveyors: the playbooks are hints, and
the checks hold for any machine.

## Handing in a proposal

`submit_proposal` takes the `Proposal` shape from `packages/schema`, which Claude sees in full as
the tool's input. Before it writes `proposal.json` into the run folder, it checks three things:

1. **The shape,** against the JSON Schema copy, and that no direction is zero, the one check
   JSON Schema can't write. A proposal that fits none of a few kinds, such as a step that is a
   "move" or a "run", is judged by the kind it names, so the message points at the real mistake.
2. **What fits together,** with `proposal_problems`: the same checks as `proposalProblems` in
   `packages/schema`, in the same words. Both test suites run the cases in
   `packages/schema/test/proposal-problems.json`, so the two can't drift apart.
3. **Every path** is in the part list.

**What is carried.** The tool's own words tell Kinora how to say who holds what (the shape is in
[motion.md](motion.md), "What the machine carries"): one carried group per thing, such as one per
pallet, with `on` for who holds it as the cycle starts; `carries: { from, way }` on a slide or
turn that lifts or pushes what stands on it, with how far it goes before it meets the thing (a
lifter, or anything a part rests on, lifts and brings the thing back down; a pusher or an ejector
pushes and leaves it where it pushed it); a `pass`
step where a thing changes hands, leaves the machine (`to: "away"`) or comes back at a station
(`at`); and `on` for a slide, turn or belt mounted on a slide or turn, such as a conveyor section
on a lift. A carried thing can be held by another
one, such as a workpiece on its pallet or a cap pressed onto a housing: its `on`, or a pass `to`,
names that thing, and it goes wherever that goes. The names `ground` and `away` are kept, so
no belt or group can have them.

A wrong proposal comes back as an error that lists up to ten problems, and nothing is written.
Claude fixes them and hands in again. A later good proposal replaces the earlier one in the run
folder, and the helper saves each into the module as its own proposal.

**A big motion in parts.** A cycle of up to about 150 steps goes in one call. A longer one would be
one very long answer, and an AI can only write so much in one: 1,081 steps in one proposal took
96,522 output tokens and nine minutes, and one mistake meant writing it all again. So Kinora builds a
big one as a coding agent builds a file:

1. `submit_proposal` with `more`: the belts, the groups, the stations and the first steps.
2. `change_steps`, as often as it takes: more steps, about 100 in a call, or a round again (below).
3. `submit_proposal()` with nothing: the motion is whole, hand it in.

Each part has the same checks as a whole proposal, so a mistake comes back at once and costs only
that part: what was in before it stays. Only steps the engineer approved may still be missing, until
the last call. The answer says how many steps there are and how long the cycle is so far, and
`cycle` shows it under "Not handed in yet".

Nothing is written into the run folder before the last call, so the helper and the engineer never
see a half-built cycle. The last call checks the whole motion again, and only then it is a draft,
or one change card when the cycle is the engineer's. What Kinora built stays until the engineer says yes
or no: when no answer comes in time, or the change can't be made, it can hand it in again. While the
engineer looks at it, a new part is refused, as their answer ends what was built. The parts
live only in the tool box: when the turn ends before the last call, they are gone, and the engineer's
motion is as it was. The instructions say so, and so do the errors a later turn gets when it goes on
with parts that aren't there. To add very
many steps to the cycle that is there, Kinora starts with `more` and no proposal.

**The engineer's edits meanwhile** stay. Such a change is put on the cycle as it is at the last call,
field by field (`onto` in `cycle.py`): Kinora's new time and the engineer's new start of one step
both count. Where the two meet, the last call is refused and names the step, belt, group or station:

- Both changed the same field, or one removed what the other changed: what Kinora built gets the
  engineer's version of it. Kinora may change it again, now that it knows, and the change card shows it.
- Both added something with the same name: Kinora must give its own another name.

The rest of what Kinora built is kept, so it puts right only that.

## Changing single steps

To fix something, Kinora doesn't hand in the whole proposal again. It says only what is different, as
a coding agent edits a file. `change_steps` (`cycle.py` in the tool box) starts from the motion it is
building in parts, if there is one. Else it starts from the newest cycle: this run's own proposal,
else the module's newest proposal while it is not accepted whole and no restore or update came after
its run started, else the saved `motion.json`.

One call holds all that belongs together, such as a new gripper, its steps and the later start of
the step after them. All of it goes in, or nothing: a mistake in one step leaves the cycle as it was.
Kinora gives only the fields that change, and the steps the engineer approved stay protected as
they are in a proposal.

What comes out has the same checks as `submit_proposal`. Where it goes depends on whose the cycle is:

- **While Kinora's draft waits** (the newest proposal is not accepted whole), the result is handed
  in as the newest proposal, which the timeline shows as Kinora's draft, and the engineer accepts it
  like any other. The tool answers "Done. The engineer sees it on the timeline as your draft."
- **Once the cycle is the engineer's** (`motion.json` took the newest proposal), only the steps it
  touched go to the helper as a change, through the run folder, and the tool waits for the answer.
- **A change of the machine itself** on the engineer's cycle, such as a new or removed group or belt,
  another axis or travel, or a station, goes as a draft to accept too: a change card holds only
  steps, and how groups hold and move.

**A round again.** Big cycles are mostly the same steps again, for another printer, nest or pallet.
Kinora writes one round out, and `repeat` of `change_steps` writes the others (`rounds.py`):

```json
{
  "first": "open", "last": "close",
  "rounds": [
    { "name": "p2", "swap": [{ "from": "door-1", "to": "door-2" }, { "from": "Printer 1", "to": "Printer 2" }] },
    { "name": "p3", "swap": [{ "from": "door-1", "to": "door-3" }, { "group": "gantry", "from": 400, "to": 1200 }], "without": ["wipe"] }
  ]
}
```

- The steps from `first` to `last`, in the cycle's order, come again for each round. "open" becomes
  "open-p2", waits for the steps of its own round, and all times stay as they are.
- `swap` puts one group, belt, carried thing or station in place of another, and the same words in the
  reasons. With `group` and two numbers it changes where that group moves to.
- `changes` sets fields of single steps, and `without` leaves steps out.
- A round starts once the round before it is over, or at its `start`. No step of it can wait for a
  round after it: nobody could say yet when this round is over.
- A step the engineer set by hand has no reason of Kinora's, so its copies get the `why` of the call.

What would quietly come to nothing is an error: a swap that finds nothing, a swap that only finds
"Door 1" in the reasons while the steps still move door 1, swaps that change only words, two changes
for one step, or a `start` when `changes` gives every step that opens the round its own.

The tool box writes the steps out in full, so a proposal, a change and `motion.json` hold only plain
steps, and nothing else in Kinemate knows about rounds.

**A change to the engineer's motion.** The tool box writes `c1.change.json` (the `ToolboxChange`
shape: why, each step it changes, adds or takes away, each group whose mount or carrying it
changes, and `allowed`) and waits for `c1.answer.json`,
as `ask_engineer` waits, with the same time limit. The shared runner (`run.ts`) hands it to the helper
(`onChange` in `RunSettings`), which:

1. reads the motion as it is now and makes the change on it (`kinoraChange` in `packages/schema`):
   a step whose start alone moves keeps who set it and its approval, any other becomes Kinora's,
   with its reason;
2. adds a `change` event to the chat, with each step before and after, and `ask`. The card and the
   chat name the steps that go first, then those that change, then the new ones, ten at most, so a
   big change never hides what it takes away;
3. with **Ask before Kinora changes the motion** on (Settings › AI, on unless you turned it off),
   waits for the engineer's Accept or Reject on the change card in the chat. Steps the engineer
   allowed in this run don't ask again;
4. makes it through the one change path (`changeMotion`), in the module's queue, so it never runs
   at the same time as the engineer's own edits;
5. adds a `change-end` event: `applied` with the steps as they went in, `rejected`, `failed` with
   why, or `no-answer`.

The answer tells the tool: "Done. It is on the engineer's timeline now.", "The engineer rejected this
change." (the instructions say not to make it again, but to ask), "No answer came in time, so
nothing changed.", or "Nothing changed:" and why. No proposal is saved for it.

**Undo.** Every change in the motion is a line in the chat with **Undo**, and **Undo all** at the
chat's end takes back every change Kinora made in that chat. Both go to the helper
(`POST …/ai/chats/<chat>/undo`, `undo` in `ai-runs.ts`), which puts each step back as it was before
the first of those changes, in one write, and adds an `undone` event. When a step changed since,
by the engineer or by a later change of Kinora's, it refuses in words ("Not undone: Top belt
changed after Kinora's change …"), so no edit of the engineer's is ever lost (`undoChanges`). It refuses too
once the module was restored or updated to another STEP file since, because the change names parts from before.

**Changing one group or belt.** `change_group(id, change, why)` changes only the fields of one
group or belt that say how it holds and moves, for a quick fix. With steps, or for several groups,
`change_steps` takes them in its `groups` and `belts`. Each kind takes its own fields, and null clears one:

- a slide: `on` (the slide or turn it is mounted on), `carries` (`{ from, way }`), `startsAt` and
  `pinnedTo` (`{ group, at }`);
- a turn: the same, and `spins` and `drivenBy` (see [motion.md](motion.md));
- a carried thing: `on` (who holds it as the cycle starts) and `copies`;
- a belt: `on` and `speed`.

A field of another kind is refused in words, such as `"top" is a belt, so "carries" can't be
changed on it. Change "on" or "speed", or use the `groups` or `belts` of change_steps.` A belt's
change rides in the same `groups` part as a group's. It takes the same path
as a step change: into the draft while Kinora's draft waits; else a change with a `groups` part,
each group with only these fields as they are after. The helper turns that into each group's
`before` and `after` (`ChangedGroup`), the change card says it in words ("Pop-up: carries from 10 →
12 mm", "Gripper: now mounted on Lift", "Pusher: pushes from 20 mm", "Pop-up: no longer carries anything"),
and the timeline and the 3D view play it while the card waits. A change to a group always asks
first when Ask before is on, and Undo and Undo all put the group back, unless it changed since. A
wrong change, such as a meeting point past its travel or a mount on a belt, comes back with the
proposal's checks, and nothing is written. One change may hold steps, groups, or both.

**The check after every change.** The helper keeps `check.txt` in the run folder (`check` in
`request.json`): what holds what as the 3D view plays the cycle, with a Wrong line for each thing
that can't be right (`checkText`, see [motion.md](motion.md)). It writes it as the run starts, after
a proposal is handed in, after each change it makes, and after each change the engineer makes by
hand while the run goes on (`motionChanged`, from the motion route), and it puts the newest one in the change's
answer (`check` in `ToolboxAnswer`). The tool's answer is then "Done. …" with the check under it,
and `cycle()` gives it as `check`. So Kinora sees at once when its change made the cycle jump or
put two pallets in one place, and fixes it before it stops.

**A long cycle.** AI programs refuse a very long answer of a tool: Claude Code puts it in a file,
which Kinora can't read. So one answer of `cycle()` holds 45,000 characters at most (`SAID_AT_ONCE`):
the check first, then what moves and as many steps as fit. `goesOn` then says how many steps are
left, and `cycle(after)` gives those after that step. A check longer than half of that says
its Wrong lines first, and how many lines it left out, also in a change's answer.

**Parts to see through.** `propose_see_through(step, parts, why)` names parts that hide a saved
step's move, such as a guard over a pop-up. It goes through the same change path, never asking
first: it only proposes. The step in `motion.json` gets `seeThrough` with the parts, the reason and
`accepted: false`, and the step's card shows them with **Accept** and **Remove**.

**Suggested views.** `suggest_views(views)` suggests one to nine views, each with a `name`, the
`parts` it shows and the side it looks `from`, in the drawing's own axes: -1, 0 or 1 for each of X,
Y and Z, as the view cube's faces, edges and corners (`SuggestedViews` in `@kinemate/schema`). With
`cut: true` the view also cuts the machine through the middle of its parts, square to that side, so
what stands in front of them, such as a guard, is cut away (see "The cut" in `docs/viewer.md`). The
tool box checks the shape, that each name is its own and that each path is in the part list, and
changes nothing. Like `play`, it reaches the page through its tool event: the run reader copies the
views into the event when they fit, and the chat shows them under the tool's row as **Suggested
views**. A click on a name frames its parts from that side, with its cut (`viewOf` in
`@kinemate/viewer`). **Add** saves it at the end of the builder's views, with its `parts` and its cut,
so it frames them afresh each time
(see `docs/viewer.md`); an added view shows its key and **Undo**. **Add all** adds the rest. Each is
one change of the views, so the stage's Undo takes it back too. A window that doesn't build only
previews.

**Suggested tour.** `suggest_tour(shots)` suggests a showcase tour of two to twenty shots
(`SuggestedTour` in `@kinemate/schema`). Each has a `title`, maybe `words`, maybe the `parts` it
frames (the whole machine without them), the side it looks `from` as a suggested view does, its
camera `move` (push, orbit, crane, slide or pull), its `seconds`, and maybe the `step` it waits for.
A shot may also set its own `camera`, as a film crew places one: a `start` and an `end`, each a
`position` and a `target` in mm in the drawing's axes, and maybe `follow`, what the whole camera
rides along with: the id of a carried thing or a moving group, or the path of a part or sub-assembly
inside one, such as the gripper at the end of a turning arm, and maybe its `transition`, how the
tour goes into it: a `cut`, a `fade` through dark, or a glide when left out, and maybe `seeThrough`,
the parts it draws see-through: `auto` for what is in the way, or a list of paths, and maybe `hides`, the parts it leaves
out. The tool box checks the shape, that each
path is in the part list (its parts, its see-through list and what it hides), that each step is in the cycle, that
each shot looks from some side and has no blank words, that no camera stands on the point it looks
at or inside a part, looks away from the machine or stands far off it, and that the cycle moves what
each `follow` names. So a tour it calls suggested is one the chat shows. It changes nothing.

**The tour guide.** The prompt tells Kinora to call `tour_guide()` before `suggest_tour`. It
answers with a `playbook` (one story that follows the product, close-ups 3 to 6 times the size of
what they show, purposeful dolly moves, the front first, never inside a part), `recipes` by kind of
machine (a conveyor, a cell, a lift, an index table, a linkage), the `machine`'s box, up, front and
right, the `distances` for a wide, station and close-up shot worked out from its size, a wide shot
worked out as an `example`, and the `cycle`: the helper's facts (`tourText` in
`packages/ai/src/tour-text.ts`). They give each moving thing's box as drawn, and, as each step
starts, where each carried thing and the group the step moves stand, in mm, with where they get to
by the step's end, and how far a turn has turned and round which line, so Kinora can place a camera
that follows a part of it. A product is somewhere else at each time of the cycle, so Kinora places the
camera of a step's shot where the product is as that step starts. The helper writes the facts to
`tour.txt` in the run folder with `check.txt`, at the start and after each change
(`writeRunCheck`), and `request.json` names the file as `tour`, and the machine's `front`. The chat shows the shots under the tool's row as **Suggested tour**, in
the same card as the suggested views. A click on a shot plays the tour from there without keeping
it. **Use tour** adds it to the builder's tours as "Kinora's tour" and opens it, as one change of `look.json`,
and **Undo** takes it away again. A window that doesn't build only plays it.

**Changing the tour's shots.** For a change to a tour that is there, such as "make shot 6 closer",
Kinora doesn't suggest a whole new one. `camera_line` tells it what stands on the timeline, and
`change_shots`, `add_shot`, `remove_shot` and `hide_in_tour` change it (`tour.py` in the tool box, `CameraLine` and
`ShotEdit` in `@kinemate/schema`).

- **The line comes with your message.** The tour made from the motion exists only on the Motion page,
  which looks along it to settle it. So the page sends its line with each message (`SentLine`: the shots,
  and where each camera stands), and the helper writes it to `camera.json` in the run folder, at the start and
  after each change (`tour-line.ts`). Shots saved in `look.json` win over the ones sent. A message sent from
  another page has no line of its own to send: without saved shots, Kinora hears that the Motion page must
  be open. Once a step is gone that a sent shot shows, such as after a new draft, the page makes that tour
  anew: then Kinora can't change the old line, and asks you to send the message again.
- **One tour.** It is one of the cycle the message is about. The line says which tour was open (`tour`: its id and its name). All changes of that run go into that
  one, whichever is open or the main one by then, and the `change` and `change-end` events keep its id (`tourId`). A
  chat from before there were several tours has none, so its changes are in the tour a module starts with
  (`FIRST_TOUR`). Once you deleted the tour, Kinora hears so and changes nothing, and **Undo** in the chat says so too
  (`TOUR_GONE`): bring the tour back first.
- **Times as the film shows them.** A shot stays on for up to a second after its own length, until the camera
  sets off for the next one. The line, the change card and the chat all count that way, as the timeline does.
- **The same path as a step's change.** The tool writes `c1.change.json` with `shots` in place of `steps`, and
  waits. The helper makes the change on the line as it is then (`kinoraShots` in `lib/kinora-shots.ts`), with
  the timeline's own rules: a shot may not cover another, and up to 100 fit. The order of the edits in one
  change is no matter. With Ask before on it always asks first. A shot you changed while the card waited is never written
  over: Kinora hears that it must read the line again.
- **Another step takes the camera along.** A camera that follows a thing is kept for the moment its shot's step
  starts. When Kinora gives the shot another step and no new camera, the helper takes the camera along to where the
  thing stands then, as the Shot panel does. It places the things by the part list's boxes.
- **The first change makes the tour yours.** It writes the whole line into `look.json`, as an edit by hand
  does. The `change-end` event says so (`made`, the shots before it), so taking back every change brings
  back the tour made from the motion.
- **Hidden parts.** `hide_in_tour` hides parts in every shot, or shows them again. For one shot, `change_shots` sets its
  `hides` and `shows` (see "Hidden parts" in [motion.md](motion.md)). The change file then has `hiding`, and the
  `change` and `change-end` events have `hides`: the whole list before and after. It writes down no shots, so a tour
  made from the motion stays so. The tool box refuses a path that is not in the part list. The helper tells Kinora when
  nothing would change, and why: the parts are hidden already, or they are fasteners, which only you switch. While the
  part list can't be read, it can show a whole hidden sub-assembly, but not one part of it.
- **Undo and Undo all** work as for steps, shot by shot, each in its own tour. One chat's changes to the motion and to the tours go
  back together, or none does. A shot that only moved to its place again, because the cycle got shorter,
  counts as untouched. So does one whose camera only went along with the thing it follows as the motion
  changed: the shot goes back, and its camera stays with the thing (`undoShots`). Undo of hidden parts takes back only
  the parts that change named: one you hid or showed since stays as you left it (`hidesAfter` in `lib/film-hiding.ts`).
  In whatever order you undo them, the last one brings the automatic tour back.

What you see while it waits is in "Kinora and the camera's row" in [motion.md](motion.md).

**Steps and shots you chose.** **Chat with Kinora** on a step's card puts the step as a chip above the box.
The message carries the chips as `steps` (id and words), the `turn` event keeps them, and the run's
first message says, before your words, "The engineer chose this step on the timeline … Change only
it, with the step tools:" with each step's fields as they are now (`chosenText` in
`timeline-text.ts`). A shot's card has the same button: its chip goes in the same `steps`, by `shot` in
place of `id`, and the first message gives that shot from the line (`chosenShotsText`).

**Things you point at.** **Add to chat** in a part's menu (or the A key on the selected parts, each with its own number) and
**@** in the chat's box point Kinora at one thing of the machine: a part or sub-assembly by its
path, which ends with its copy's number, so it is one copy at one place, or a belt or moving group
by its id. Each gets a number, on its chip, on a pin on the thing in 3D (`pins.ts` in
`@kinemate/viewer`), and in the words as "@1". A thing keeps its number for the whole chat
(`refs.ts`). The message carries them as `refs` (`ChosenRef`: number, words, and `path` or
`mover`), the `turn` event keeps them, and the run's first message lists every numbered thing of
the chat, a part with the middle of its box in mm, and says which ones this message is about
(`chosenRefsText` in `timeline-text.ts`). Kinora writes "@1" in its answer, and the chat shows it
as the number's mark: pointing at it lights the pin, a click shows the thing in 3D.

**Approved steps.** A step the engineer approved (see [motion.md](motion.md)) is theirs. In code,
not only in the instructions:

- Its start may change: its start rule and its wait.
- Any other change (its time, `to`, profile, or what it moves), or taking it out, is refused, with
  a plain reason such as `Step "lift" is approved by the engineer. You may only move its start, not
  change "time". Ask first with ask_to_change_approved.` Nothing is written.
- `submit_proposal` is refused the same way.

The rule is `approval_problems`, checked against the cases in
`packages/schema/test/approval-problems.json`. The helper holds to it too: the draft never gets past
an approval (`mergeProposal`), nor does a change to single steps (`kinoraChange`).

An approved move's group counts too: a draft that changes the `axis`, the `origin` or the
`travel` of the group it moves is refused as `its group's "travel"`, and one that takes the group
away as `its group`. The helper keeps the group as you saved it (`mergeProposal`).

**Asking first.** `ask_to_change_approved(step, change, why)` asks the engineer: "Kinora asks to
change a step you approved, "Stopper 1 to 25 mm": time 1 s → 0.3 s. The pallet is light." It is a
question like `ask_engineer`'s, with exactly the options **Allow** and **Deny** (`ALLOW_OR_DENY` in
`packages/schema`), so the chat and the dock show it as an Allow / Deny card, under "Kinora asks
first", with the tag "Approved step". The tool box doesn't know your language, so its question file
holds plain facts instead of a sentence: the step, each thing that would change, and why (`approved`,
the `ApprovedAsk` shape). It names everything as the timeline does, a copy of a carried thing too.
The helper writes the question from them (`approvedQuestion` in `packages/ai`).

You are never asked about a change that can't be made, such as a slide past its travel or a thing
passed to itself: the tool box refuses it at once and says why (`never_fits`). It still asks about a
change that fits once Kinora changes something else with it. A step that waits for the one it takes
out can wait for another, a turn can be set to spin past its travel, and a new draft can bring the
station or the gripper it names. Then:

- **Allow** lets that one change through, for this run: Kinora gets "The engineer allowed it. Now
  make exactly that change with change_steps: a step in `changes` or `remove`, its group in `groups`." The proposal it
  hands in names the step in `allowed`, with the time of the approval you saw
  (`{ "id": "s2", "at": "2026-12-13T09:00:00.000Z" }`), which only the tool box writes, so the
  draft takes the change. Kinora can't write `allowed` itself: the tool box drops it. Approve the
  step again, and the Allow counts no more (`allowedIn` in `packages/schema`): Kinora asks again.
  A plain step name, as older proposals have it, lets nothing through.
- The change may be the step's `time`, `to`, `profile` or `at`, or the `axis`, `origin` (a turn's)
  or `travel` of the group it moves: "its group's travel 25 mm → 30 mm".
- When you let it take a step out, the group that step moved may go too, unless another approved
  step moves it.
- **Deny**, or no answer: "The engineer kept this step as it is. Skip it." Words of the engineer's
  own come back with it.

## One question of the compare page

On the compare page (see [viewer.md](viewer.md#the-compare-page)) you can ask Kinora about one question, such as "How
far does it travel now?". Finding the changes needs no AI, and she is asked only when you click **Ask Kinora**.
Her answer changes nothing until you accept it.

- **The run** is a small one of its own (`ai-asks.ts` in `apps/web/src/server/`), not a turn of a chat: no chat file,
  no session to go on from, and its own instructions (`update-question.ts` in `packages/ai`). Its one message holds
  the question with its facts, what the motion says of the things it is about, and what else changed beside them.
  A few seconds and a few cents are usual.
- **The tool box** looks at the newer file, which the module isn't on yet. `asks: "question"` in `request.json` leaves
  only the five tools that look, and adds `answer_question(why, answer, cannot_tell)`. The answer goes to the helper as
  `<id>.reply.json` and is checked like yours: one that doesn't fit the question goes back to her with the reason.
  When nothing settles it, she says so and what to check.
- **Asking first.** You asked her to look, so the tool box runs at once. With **Ask first** on, a web lookup the AI
  program asks about is refused, because this card can't ask you.
- **One at a time on a machine.** A question and a chat's turn never run at once on the same machine. On another
  machine they do.
- **What is kept.** The questions and replies stay in the helper's memory until the module changes files, so a reload
  keeps them and a restart doesn't. The usage line stays, with the question in `asked`. The run folder and the
  program's session go. Questions work in an empty folder (`questions` in the local cache), the same one again each
  time, because Claude Code keeps a folder of its own for each folder it ran in. Questions that run at once have one
  each (`questions-2` and so on), so their settings and sign-ins never mix.
- **The route** is `update/ask` of the newer revision: `POST` asks, `GET` gives the news (with `wait`, once there is
  some) and `DELETE` stops her.

## If the app closes mid-run

Claude Code keeps running when the program that started it dies, so a closed or crashed app
would leave it running and spending. Every second the helper writes Claude Code's process number
into `beat` in the run folder. The tool box watches it: after 30 seconds with no new one, or once the
file is gone, it ends that process, then itself. It counts its own looks, four a second, not the time
on the clock, so a computer that wakes up from sleep doesn't end the run. 5 seconds were too short: with
a big machine on a busy computer (a load of 43), a helper that was fine wrote none for over 7 seconds.
The tool box doesn't simply end its parent: on Windows that is the `.venv` launcher that started its
Python, not Claude Code.

When a helper starts, it ends what such a run left (`closeLeftoverRuns`): it writes the
usage line from the run's last `note.json`, ended `app-closed`, with the US dollars as Kinemate's
estimate; adds that end to the run's chat, if it has one; and deletes the run folder. Deleting the folder also
deletes `beat`, so a Claude Code that still runs is ended by its tool box at once. A
proposal handed in before the close is already saved. The run itself never goes on, but the chat
does: its next turn resumes the chat's Claude Code session (see [Turns](#turns)).

**Two copies of Kinemate** can be open on one computer, such as the desktop app and `pnpm dev`, and they share the
folder of the runs. So a helper only ends the runs of a helper that is gone (`own-folders.ts` in `packages/workspace`):

- **Whose run it is** stands in the folder's name, `run-<helper>-<id>`, from the moment the folder is there. The
  helper's part is 12 random letters and digits, new at each start.
- **Whether that helper still runs:** each one listens on a local socket of its own, `helpers/<helper>.sock` in the
  local cache, or a named pipe on Windows. When that path is too long for a socket (over 100 bytes), it is
  `/tmp/kinemate-<helper>.sock`, never in `TMPDIR`, which can differ from one program to the next. The one that starts knocks: when nobody listens, the helper is gone. The
  system closes a socket the moment its program ends, also after a crash, so a run is closed even when you open
  Kinemate again a second later. A process number can't say this: another program may have it by now.
- **In doubt it lives.** An answer that doesn't come in 2 seconds, or any other error, leaves the folder for the next start.
- **A helper that can't listen,** such as when its folder can't be written, still works. Its part of the name starts with
  `mute`, and a starting helper leaves what it made for a week, because it can't ask. No run goes on that long.

The folders of the geometry jobs (`jobs/job-<helper>-<id>/`) are kept apart the same way (`removeLocalJobFolders`), and so are
the half downloads of speech models and samples (`<name>.<helper>-<id>.part`, `removeLeftoverParts`).

## Real runs and the score

Tests never spend money, but the prompt and the tool answers are only right when a real Claude
finds what moves. `claude/real-run.test.ts` in `packages/ai` runs your own Claude Code once, signed in,
on the test conveyor. It builds the conveyor, makes its part list with the worker as the helper
does, starts a run, and gives no answer to questions, so Claude goes with its evidence. The run
gets the same files as one in a new module of the app: each proposal it hands in is kept as the
next `pNNN`, with what holds what in it, so its `cycle` tool reads and checks its draft. It prints
what Claude does, the time, the cost and the score, and keeps everything in `.cache/real-runs/`.
CI never runs it. Each run spends real money from your plan or key: about US $0.30 on the test
conveyor, and the run stops at a US $2 spending limit.

```sh
KINEMATE_REAL_RUN=conveyor pnpm exec vitest run packages/ai/src/claude/real-run.test.ts --silent=false
```

`KINEMATE_REAL_RUN` can also be `cell`, the other test machine, or a STEP file of your own (add
`KINEMATE_REAL_RUN_UP=z` when Z is up). A run on your own file can't be scored, and is never recorded.
`KINEMATE_REAL_RUN_HINT` is what you would write in the chat, such as a cycle with many rounds,
`KINEMATE_REAL_RUN_MODEL` picks another model, and `KINEMATE_REAL_RUN_USD` another spending limit.

The same turn on another program is recorded with `scripts/record-turn.ts`, which also prints the
score: `record:acp` for the ACP programs (see "ACP programs" in [ai-provider.md](ai-provider.md)),
and `record:codex` for your own Codex, signed in as you or on the provider in your Codex settings:

```sh
pnpm --filter @kinemate/ai record:codex -- --scenario find
pnpm --filter @kinemate/ai record:codex -- --scenario stop
pnpm --filter @kinemate/ai record:codex -- --scenario resume
```

Each uses your plan or key like one chat turn. `--model <id>` and `--effort <level>` choose the
model; without them Codex uses the one in your settings. Everything is kept in
`.cache/codex-recordings/codex/`, and the cleaned transcript goes to
`packages/ai/test/codex/codex-<version>-<scenario>.ndjson` (`CODEX_CLEANING` in
`codex/recording.ts` says what is taken out). Look at it by eye before you commit it: it must hold
no email, key or name of yours.

**A score on every AI.** `score:real` runs the same first turn on any AI and scores it, but records
nothing: `--program` is `claude`, `codex`, `agy`, `gemini` or `opencode`, with `--model` and
`--effort` as above. It prints the model that did most of the turn, the time, the cost and the score,
and adds them as a line to `.cache/real-runs/scores.jsonl`. As in the Claude Code run above, a
question gets no answer, so Kinora goes with its evidence.

```sh
pnpm --filter @kinemate/ai score:real -- --program agy
```

The same run through the page is one browser test. It imports the test conveyor, presses **Detect
motion** in the chat, answers every question with "Let Kinora decide", and checks that the camera
followed, the proposal is listed, every point is right and the run cost under US $1. Then it asks a
follow-up in the same chat, which Kinora answers from its resumed session without handing in another
proposal: two runs. It keeps the
proposal and its score in `.cache/real-runs/page-<time>/`. The browser tests use the stand-in Claude
Code unless `KINEMATE_E2E_REAL_CLAUDE` is set, so only this command spends money:

```sh
KINEMATE_E2E_REAL_CLAUDE=1 pnpm e2e:local --grep "real Claude"
```

**The score** (`kinemate-score <proposal.json> <truth.json>`, in `packages/test-machines`)
compares the proposal with the test conveyor's truth file, point by point:

| Points | Right when |
| --- | --- |
| 2 belts | a belt's top is within 30 mm of the truth's, and it runs the truth's way |
| 3 stations | a station is within 30 mm of where a pallet stops, along the flow |
| 3 stoppers and the pop-up | one slide holds exactly the parts that move (fasteners may come along), along the truth's axis, and reaches the same places within 5 mm. A slide along +Y drawn at 0 and one along -Y drawn at its travel are the same |
| 2 drive pulleys | one turn holds the shaft at the motor end and its pulleys, about Z, through the shaft's centre line within 30 mm |
| 1 for the pallets | every pallet rides on its own layer's belt |

Two more checks stand outside the 12 points (`carry_check`, printed after the score and in `--json`
as `carry`): each pallet is its own carried group, and the pop-up carries its pallet from where it
meets it (the truth's `freeTravel`, within 2 mm).

The draft cycle is checked too, outside the 12 points: it should move every slide and run both
belts. The truth file has no times, and the engineer changes the cycle anyway.

The test cell (`uv run kinemate-make-test-machine cell`) is scored the same way, with 19 points,
because it is not a conveyor. The truth file's `kind` picks the checks. The points are listed in
`packages/test-machines/README.md`.

**Measured** (Claude Opus 5.5 on a plan login, Claude Code 2.1.337, 12 December 2026):

| Runs | Score | Tool calls | Time | US dollars | Longest tool answer |
| --- | --- | --- | --- | --- | --- |
| First prompt, 2 runs | 9/12 | 17 to 18 | 57 to 62 s | 0.33 to 0.35 | 6,655 characters |
| Tuned, 4 runs in a row | 12/12 | 9 to 12 | 55 to 80 s | 0.25 to 0.33 | 2,777 characters |
| A real 53 MB conveyor, 3 runs | 12/12 by eye in the last 2 | 14 to 17 | 107 to 170 s | 0.62 to 0.84 | 7,241 characters |

A real file costs more: it has more different parts to look at, and Claude thinks longer. Its
runs are checked by eye against notes on what really moves, since it has no truth file.

**A big cycle, in one answer and in parts** (Claude Opus 5.6, Claude Code 2.1.357, 30 December 2026, one
run each). The test cell, with the request to run one full cycle and then 40 more empty ones. Both runs
made 748 steps with nothing Wrong in the check:

| Handed in | Score | Largest answer | All answers | Time | US dollars |
| --- | --- | --- | --- | --- | --- |
| Whole, in one answer | 18/19 | 46,553 tokens | 63,922 tokens | 427 s | 2.34 |
| In parts, with `repeat` | 18/19 | 7,426 tokens | 18,127 tokens | 147 s | 1.20 |

The missing point is the request, not a mistake: the score wants the index table to turn 90 degrees a
cycle, and 41 rounds turn it 41 times that. The cell with no request, 25 steps in one
`submit_proposal`, got 19/19 in 120 s.

What tuning changed:

- The prompt says that a belt's pulley shafts turn, and that parts fixed to a moving part move
  with it.
- It says that a station is where a pallet's centre stops, not the stopper.
- It says that a cylinder's travel is its whole stroke, often in its name, and that copies of one
  moving part may be drawn up or down. Before, Claude took how far the pallet was lifted as the
  stroke, and called every stopper up.
- Each row of copies now gives every copy's own place. Before, a row gave the first copy's place
  and five paths, so Claude guessed where the sixth pallet was.
- The `submit_proposal` tool says that a cylinder's `modelledAt` is how far its rod is out of its
  body, not how high what it lifts stands, and that each group starts the cycle there. A lift drawn
  at full stroke, holding a pallet 70 mm over the belt, was handed in as drawn at 70.

**Measured on every AI** (the test conveyor, one first turn each, no answers to questions, 19
December 2026). Claude Code ran through `claude/real-run.test.ts`, the others through `score:real`.
A dollar figure without "exact" is Kinemate's estimate from the tokens: on a plan the turn is paid
by the plan.

| AI | Model | Score | Tool calls | Time | US dollars |
| --- | --- | --- | --- | --- | --- |
| Claude Code 2.1.337 (plan) | claude-opus-5-5 | 12/12 | 15 | 151 s | 0.82, exact |
| Antigravity 1.5.25 (plan) | gemini-4-neon, its default | 12/12 | 29 | 308 s | 1.06 |
| Codex 0.179.0 (ChatGPT plan) | gpt-6-luna, its default | no proposal | 8 | 22 s | under 0.01 |
| Codex 0.179.0 (ChatGPT plan) | gpt-6-luna, high effort | 1/12 | 11 | 70 s | 0.01 |
| Gemini CLI | not run | | | | |
| OpenCode | not run | | | | |

What went wrong where:

- **Codex.** The plan offers only gpt-6-luna and gpt-5.6-luna; gpt-6.2-sol was refused ("not
  supported when using Codex with a ChatGPT account"). On its default effort, luna asked how pallets
  change belts, got no answer, and stopped without handing anything in. On high effort it handed in
  an empty proposal, then one with only the belts, the pallets and the pop-up: no stoppers, no
  stations, no cycle, and both belts the wrong way. A small model is not enough for Kinora's first
  turn; a larger Codex model needs an OpenAI key or another plan.
- **Gemini CLI** is not installed on this Mac and has no Google sign-in, so it has no score yet.
- **OpenCode** is not installed either. A downloaded copy (`pnpm dlx opencode-ai`) with no provider
  or key set up sat silent until the 15-minute time limit, with no tokens used: with nothing to run
  on, a run waits instead of failing. It should fail at once with a plain message; not fixed yet.

## Real tries on the Motion page

The score checks one hand-in. `e2e/kinora-real.spec.ts` checks the whole way an engineer works with
Kinora on the test conveyor, through the page, with your own Claude Code: the chat bar, **Chat with
Kinora** on a step's card, Accept on change cards, the row's approval check, Allow or Deny, a reload
and a restart of the helper. Each request is checked against the truth file and motion.json, never
against fixed numbers:

1. Detect motion: the proposal gets every point, the draft plays, Accept all.
2. On the slowest step of a slide, "This step is too slow, make it 0.3 s": one change card, and only
   that step's time changed.
3. One row approved, then "Make the whole cycle about 20% faster": Deny when Kinora asks to change an
   approved step. Approved steps keep their time and travel, and the cycle is shorter.
4. The engineer drags the pop-up's lift to the start by mistake, then says the pallet must stop at
   the third stopper before the lift goes up: when the lift starts, that stopper stands up.
5. "What did you change in my last two messages, and why?" names the steps. After a reload, and
   after the helper starts again, Kinora still tells numbers that only the chat holds (the cycle time
   before, and a step's time before), in one chat and one Claude Code session.
6. A web lookup of a cylinder's stroke: a web tool row shows and the answer names the site. It names
   a real product, so its words come from outside the repository (`KINEMATE_KINORA_WEB_ASK`).
7. A step added by hand on an empty row (the engineer empties a stopper's row first when none is),
   then "Set this step's time to match its neighbour": only that step changes, to a neighbour's time.
8. `/real`, picked from the / list: every belt gets a speed, each drive pulley turns with its belt
   and has no steps, Kinora asks at most four questions, and the check has no Wrong line after.
9. `/fill`, with "There are 8 pallets in the machine at once.": the pallets and their copies come to
   8, each copy stands at a station, and the check has no Wrong line after.
10. `/tour`: Kinora reads the tour guide ("Planning the tour" in the chat), then suggests a tour of 4
   to 12 shots, with one of the whole machine, at least two that wait for a step the cycle has, at
   least two with a camera of its own, one of which follows a pallet, and at least three things at
   work (the groups its parts frame and what its steps move). **Use tour** adds it to `look.json`,
   and it plays from its chat card until Escape.

```sh
KINEMATE_E2E_REAL_CLAUDE=1 pnpm e2e:local --grep "Kinora takes"
```

`KINEMATE_KINORA_ONLY=4,7` runs some requests only; without 1, `KINEMATE_KINORA_SEED` names a
`proposal-file.json` an earlier try kept, which stands in for finding what moves.
`KINEMATE_KINORA_EFFORT=High` picks the effort in the bar (Medium unless you say). Every run's usage
line goes into `.cache/real-runs/kinora-ledger.jsonl`, and no request starts once the ledger is
within US $0.75 of US $9.50. Each try keeps its proposal, score, motions and Kinora's words in
`.cache/real-runs/kinora-<time>/`.

**Measured** (Claude Opus 5.5 on a plan login, Claude Code 2.1.337, 13 December 2026). Every
request ran from the page with Opus 5.5 at Medium chosen in the bar; a step request is one run of a
resumed session, so most of its input is cache reads:

| Request | Medium runs | Passed | Seconds | US dollars | Output tokens |
| --- | --- | --- | --- | --- | --- |
| 1. Detect motion | 5 | 3 (11/12 twice) | 74 to 113 | 0.28 to 0.54 | 8,019 to 12,814 |
| 2. One step to 0.3 s | 3 | 3 | 6 to 9 | 0.03 to 0.05 | 194 to 314 |
| 3. 20% faster, a row approved | 3 | 3 | 21 to 24 | 0.07 to 0.09 | 1,604 to 1,758 |
| 4. Stop before the lift | 3 | 3 (one read by hand: the test then picked the wrong step) | 11 to 20 | 0.06 to 0.10 | 481 to 1,399 |
| 5. Memory, reload, restart | 2 tries of 3 runs | 2 | 4 to 9 a run | 0.02 to 0.03 a run | 66 to 686 |
| 6. A stroke from the web | 1 | 1 | 15 | 0.08 | 1,468 |
| 7. Match the neighbour | 2 | 2 | 7 to 13 | 0.04 to 0.06 | 324 to 609 |

After the prompt learned speeds, start places, spinning tables, driven pulleys and copies (13 December
2026, Medium, one try): 1 got 12/12 in 133 s for US $0.72, and its first draft already gave both belts
200 mm/s, made all four pulleys turn with their belts and started two stoppers up. 2, 3, 4 and 7 passed
as before (US $0.09 to $0.17 each). 5 answered right, but the test then wanted a group's whole name
word for word ("Pop-up lift", where Kinora wrote "the pop-up"); it now also takes the name without its
brackets, or its first word when that is the only group's. 8 passed in 202 s for US $0.80: 2 questions,
6 change cards, and the one Wrong line left (a lift that jumped as the cycle started again) gone. 9 put
the two copies at the two free end stations, with no Wrong line, for US $0.33; the test then counted
only pallets named by their parts, not by their assembly, and now takes both.

10, `/tour` (16 December 2026, Medium, one try, on the cycle a kept proposal gave): one run, 27 s, US
$0.37, 2,706 output tokens, no change cards. Kinora suggested 8 shots in the cycle's order: the whole
conveyor orbited, then the pop-up, the stoppers and the belts, each waiting for its step, and the
whole cycle pulled back from at the end. They showed 6 moving groups.

With the tour guide and cameras of its own (same day, same kept proposal, two tries): the first, in
50 s for US $0.44, placed a camera in all 7 shots, close to what each shows, but followed nothing, as
the guide only offered it. The guide and the prompt now say at least one shot follows the product on
its way. The second, in 47 s for US $0.30 with 4,807 output tokens and no change cards, placed all 8
cameras and followed a pallet twice: one to Stopper 1 on the top belt, one along the return belt
under it. It showed both belts, the pop-up and two pallets at work; the test then counted only the
groups a shot's parts frame, and now counts what its steps move too.

On the test cell, with no answers to its questions, the same prompt got 19/19 in 128 s for US $0.48.
It marked the index table as spinning, with a move of 90 degrees each cycle, gave the outfeed belt a
speed and made its pulleys turn with it. The score now reads a table that spins by how far its moves
turn it each cycle, since its travel says nothing.

Request 1 at High, once, for the miss: 12/12, 102 s, US $0.39. All the tries together, with the
ones that found mistakes in the test itself, spent US $3.37 in 24 runs.

What the tries showed:

- **Finding what moves** at Medium missed one point twice in five runs: it took the pop-up as drawn
  70 mm up, because the pallet stands 70 mm over the belt, though the cylinder is out its full
  80 mm. Its other runs, and the run at High, reasoned the same facts to 80. The tool description
  above helped in some runs but not every one, so it is a limit of Medium.
- **Step requests** passed at Medium every time, in under 25 s and for US $0.02 to $0.10 each. Kinora
  changed only the steps asked, moved only the start of approved steps, asked before anything else
  (and took a Deny), said when it couldn't reach 20% because of approved steps, and offered a way.
- **Its memory** held after a reload and a restart: every turn resumed the one session.
- It noticed a step the engineer had moved by hand, and asked whether to put it back.
- Its first draft can hold a move to where a group stands already, such as a lift drawn up that the
  first step "lifts". The timeline now shows where each move starts, so a later turn sees it.

So High stays the default for finding what moves. Medium is enough for changing single steps and
for questions, at about the same price per run.

**What is carried, tried for real** (Claude Opus 5.5 at Medium, 13 December 2026). On a customer's
two-level pallet conveyor, kept outside this repository, an earlier run had made the lifted pallet a
slide of its own, to lower it with its lift. Asked once to find what moves again, with the hint that
the pallet comes down with the lift only until it sits on the belt and that the pallet at the lift
then leaves the line, Kinora asked before it took out the approved step that lowered the pallet, and
handed in: one carried group per pallet, the lift with `carries: { from: 12 }` (the pallet is drawn
88 mm up, the cylinder strokes 100), a new station at the end of the belt, a pass to away once the
pallet gets there, and a pass that brings it back at the last stopper. Worked out by `placesOf`:
no two things in one place, and the cycle ends as it began. One run, 138 s, US $0.88.

On the test conveyor the same day, one run through the page: 12/12, both carry points (six pallets,
each its own group; the pop-up carries from 10 mm), 135 s. Asked a question next, Kinora read the
"Wrong" line of its own draft and said that two pallets end at the same place. Both turns: US $0.60.

**A machine that is no conveyor, tried for real** (Claude Opus 5.5, the default effort, 13 December
2026). `e2e/kinora-cell.spec.ts` imports the test cell through the page, asks Kinora to find what
moves, answers every question with "Let Kinora decide", and scores the hand-in with the cell's
19 points:

```sh
KINEMATE_E2E_REAL_CLAUDE=1 pnpm e2e:local --grep "test cell"
```

| Run | Points | Seconds | US dollars | What it missed |
| --- | --- | --- | --- | --- |
| 1 | 18/19 | 141 | 0.67 | no station where the pusher leaves the part on the belt |
| 2 | 18/19 | 151 | 0.60 | turned the index table the other way, after a question nobody answered |
| 3 | 19/19 | 157 | 0.62 | nothing |
| 4 | 18/19 | 147 | 0.55 | guessed the outfeed lift's stroke as 100 mm, after a question nobody answered |

The dollars are worked out from each session's token counts, at the rate the last run's exact cost
gives. The number the test prints is lower: it is the cost when the proposal was handed in, before
the run ended. The prompt changed between the runs, as listed below; run 4 used it as it is now.

Every run found the things no conveyor has, with no hint: the cap passes to the gripper once the
jaws close and to its housing once pressed on, so it turns with the table and rides out with the
housing; the housings start on the index table; the pusher pushes from 20 mm; the pushed housing
passes to the outfeed belt, which is mounted on its lift; the housing leaves at the end of the belt
and a new one comes in. Runs 1 and 3 bring a new cap in too, so their cycle ends as it began. Run
1's hand-in was then played in the app by hand: the housing goes down with the belt on its lift,
with its cap on. The points are as the score counts them now (see the last point below).

What the runs changed:

- The prompt no longer reads as if every machine had a belt. It says what a carried thing rests on
  in any machine (a belt, a fixture on a table or a shuttle, a gripper, another thing, or nothing
  that moves), that a thing a pusher moves onto something else needs a pass to it, and that a
  station is also where a pusher or a gripper sets a thing down.
- Which way an index table turns can't be read from one drawing alone, so Kinora asks. The prompt
  now gives the rule an engineer would use: no part reaches the unload place before it was worked
  on. Run 3 turned it the right way and said why: the empty fixture is the one just unloaded.
- A stroke that no part's name gives is asked for, as it should be. The cell's outfeed lift has
  only a guide named 150 and no drive, so run 4 asked, got no answer, guessed 100 mm and marked it
  as not sure. With an engineer at the screen that is one click.
- The test conveyor was scored again after each change of words, through the page: 11/12 once (a
  station where a pallet is drawn on its way between two stoppers, and stopper 1 left out of the
  cycle), then 12/12 with both carry checks and a full cycle, once the prompt said that each
  stopper has its own station and that the draft moves every slide. US $0.47 and $0.58.
- Two of the score's checks were stricter than the machine: a pulley found as a turn of its own on
  the lift counted as missing from the lift, and the belt had to run after the lift moved. Both
  are right either way, and the score now says so.

**The recording.** With `KINEMATE_RECORD_RUN=1`, a run that gets 12/12 is saved to
`packages/ai/test/recordings/run-test-conveyor.jsonl`, with only the fields Kinemate reads (see
the recorder in [ai-provider.md](ai-provider.md)): tool uses and token counts, never the words
of tool answers. A unit test plays it back through `RunReader`. Look at it by eye before you
commit it. Record it again after updating the Agent SDK, as with the test question.

Each line is one message Claude Code sent, in order, cut down to the fields Kinemate reads:

| Line | What it is |
| --- | --- |
| `system`, `init` | The start: model, Claude Code version, the tools Claude may use, and whether the tool box connected |
| `assistant` | One of Claude's turns: its tool calls with what it asked, or its text, and the turn's token counts |
| `user` | A tool's answer going back to Claude (the "user" turn in Claude's message format, not the engineer). Only which call it answers and whether it failed |
| `system`, `thinking_tokens` | A sign that Claude is thinking, without the thinking |
| `rate_limit_event` | Whether the plan's limit still allows work, and when it resets |
| `result` | The end: how the run ended, Claude's last message, the cost, the time and the token totals |

When the tool box didn't connect, the run ends at once. Claude Code doesn't say why, so Kinemate starts
the tool box once more by itself (`toolbox-failure.ts`) and sends what it says as the `log` of the `end`
event: for **Details** in the chat, and for the helper's log.

Real ids are long and change every run, so the recorder renames them with one counter: `m1`,
`m3` for Claude's turns (messages) and `t2`, `t4` for tool calls. A turn that calls several tools
at once comes as several `assistant` lines with the same `m` id, each followed by its answer.
