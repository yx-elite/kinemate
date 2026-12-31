# Kinora with the engineer in the loop

For contributors. How Kinora, the chat agent, works with you while it runs: what talks to what,
where Kinora stops and waits for you, and what happens to your answer. Kinora runs on the AI
you picked in **Settings › AI**. This page and its diagrams use Claude Code as the example; the other
AIs go through the same steps. Kinora never changes your machine's motion behind your back.

This page is the map. The details of each part are in [ai-runs.md](ai-runs.md) (runs, tools,
turns), [ai-provider.md](ai-provider.md) (the AIs, how each is found, sign-in) and
[motion.md](motion.md) (the motion and its checks).

## The whole turn at a glance

One turn starts when you send a message and ends when Kinora stops. On the way, Kinora may stop
and wait for you three times: a question, a tool it wants to use (with **Ask first**), and a change
to your motion. The diagram follows one turn that has a question, a proposal and a change.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="diagrams/kinora-full.dark.svg">
  <img src="diagrams/kinora-full.light.svg" alt="A swimlane of one turn in five lanes (you, the page, the helper, Kinora, the files): you send a message, the helper starts Claude Code, Kinora looks at the machine, asks you through a question file and a card, your answer goes back as an answer file, Kinora hands in a proposal that the helper saves as a draft you accept, later Kinora changes a step through a change file and a change card, you accept, the helper writes the motion, Kinora reads the check and the turn ends">
</picture>

1. **You send a message.** The page sends it to the helper (`POST ai/runs`).
2. **The helper starts the run.** It checks that this window builds the module, writes the run
   folder and starts your Claude Code, or resumes the chat's session.
3. **Kinora looks at the machine** through the tool box: the part list, never the STEP file.
4. **Kinora asks you.** The question becomes a card. Kinora waits.
5. **You answer, or skip.** Your answer goes back as a file, and Kinora goes on.
6. **Kinora hands in a proposal.** The helper saves it in the module. The timeline shows it as
   Kinora's draft, and you accept it, or not.
7. **Kinora changes a step** of the motion you accepted. The change waits on a card until you say
   yes or no.
8. **The turn ends.** The helper saves the usage line and the chat, and deletes the run folder.

## The parts

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="diagrams/kinora-parts.dark.svg">
  <img src="diagrams/kinora-parts.light.svg" alt="The parts of a run: the Motion page talks to the local helper; the helper starts Claude Code; Claude Code talks to the Claude model over HTTPS and to the tool box over MCP; the helper and the tool box swap files in the run folder; the tool box reads the part list; the helper writes the chat file and the module">
</picture>

| Part | Where | What it does |
| --- | --- | --- |
| **Motion page** | the browser, `apps/web/src/components/motion/` | The chat, the cards on the dock and the timeline. It only talks to the helper |
| **Local helper** | Next.js route handlers and `apps/web/src/server/ai-runs.ts` | Runs one run at a time on each machine, and any number of machines at once. Checks the builder lock, keeps the events for the page, saves the chat, proposals and changes |
| **Runner** | `packages/ai/src/run.ts` (`startRunWith`, shared) and `packages/ai/src/claude/run.ts` (the Claude adapter), inside the helper | The adapter starts Claude Code through the Agent SDK and reads its messages as events; the shared part watches the run folder every 250 ms and writes the heartbeat every second |
| **Claude Code** | your own install, found by `packages/ai` | The agent. It runs sealed: none of your settings, hooks, skills or other MCP servers, no shell and no file editing. Only the tool box and two web tools |
| **Claude model** | Anthropic, over HTTPS | Thinks. Claude Code talks to it with your login or your API key |
| **Tool box** | `apps/toolbox`, Python, an MCP server | The only way Kinora acts. Its tools read the part list, the cycle and the camera's shots, ask you, hand in proposals, change steps and shots, suggest views, and plan and suggest a tour |
| **Run folder** | `runs/run-<helper>-<id>/` in the local cache | `request.json`, the `questions/` folder, the `beat` file, `check.txt`, `camera.json` and `proposal.json`. The tool box and the helper talk only through it: no port is opened |
| **Part list** | `tree.json` and `parts.json` in the cache | What the tool box answers from |
| **Module** | the workspace, shared | `motion.json`, the tours in `look.json` and `proposals/pNNN/`. Only the helper writes here, through the one change path |
| **Chat file** | `chats/<workspace>/<module>/<id>.jsonl` on this computer | Every event of every turn, one line each, written the moment it happens |

Three rules hold the loop together:

- **Kinora only acts through the tool box.** It can't write a file, run a command or reach
  another program. Each thing it can do is one tool, and each tool checks its input.
- **Files, never a port.** The tool box writes a question or a change as a file and waits for the
  answer file. Each answer file is written in one step (a temporary file, then a rename), so the
  tool box never reads half of one.
- **Only the builder decides.** Only the window that builds the module can start a run, answer it
  or stop it (`Builders.asBuilder`). Others see the chat, but no bar and no buttons.

## One turn

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="diagrams/kinora-turn.dark.svg">
  <img src="diagrams/kinora-turn.light.svg" alt="A sequence of one turn: the page posts the message; the helper writes request.json and starts or resumes Claude Code; in a loop Claude calls the tool box, gets plain answers and sends events while the page asks for news with a long poll; Claude hands in a proposal, the tool box writes proposal.json, the helper saves it into the module and the page sees the proposal and the end">
</picture>

- **Start.** `POST ai/runs` carries your words, the model, the effort and **Auto** or **Ask
  first**. The helper writes `request.json` (paths to the part list, the motion and the
  proposals) and `check.txt`, then starts Claude Code. A later turn of the same chat resumes the
  chat's Claude Code session, so Kinora remembers what it looked at.
- **What Kinora is told first.** Before your words: the timeline as it is now (you may have
  changed it by hand), the newest proposal, the steps you chose and the things you pointed at
  (`@1`, `@2`, see [below](#when-you-point-kinora-at-a-part)).
- **The page follows.** It asks `GET ai/runs/current?after=<n>&wait`. With nothing new, the
  helper holds the answer up to 25 seconds, so news shows at once. A reload starts again from
  the first event and never stops the run.
- **Events.** Every event (`turn`, `text`, `tool`, `question`, `permission`, `change`,
  `proposal`, `cost`, `end` and more) goes to the page and into the chat file the moment it
  happens. A crash keeps the chat up to that point.
- **Showing you things.** `select_steps` picks steps on your timeline and `play` plays a part of
  the cycle. While the chat is open, the camera follows the parts Kinora looks at.

## When you point Kinora at a part

You can point Kinora at one thing of the machine instead of naming it: a part, a belt or a moving
group. Each gets a number, and you, the chat and Kinora all use that number.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="diagrams/kinora-refs.dark.svg">
  <img src="diagrams/kinora-refs.light.svg" alt="A data flow of numbered refs: you point at a thing, it gets a number, the number drops from its pin in 3D into its chip, the message sends it; the helper tells Kinora every numbered thing, Kinora answers with @1 and a short name, and the chat shows @1 as the number's mark, which lights the pin and shows the thing in 3D; the turn event in the chat file keeps the numbers, so later messages use the same ones">
</picture>

1. **You point at a thing.** Use **Add to chat** in a part's menu, press **A** on the selected
   part or parts, or type **@** in the chat's box and pick a part, belt or moving group.
2. **It gets a number** (`numberFor` in `refs.ts`). A thing the chat already points at keeps its
   number; a new one gets the next free number. A part is one copy at one place: its path ends with
   its copy's number.
3. **Chip and pin.** The number shows on a chip above the chat's box and on a pin on the thing in
   3D. When you add it, the number drops from the pin into the chip (`landChip`). The pins are in
   the text colour; only the one under your pointer is lime.
4. **You send it.** The message carries the numbered things as `refs`: each with its number, its
   words, and the part's `path` or the group's id (`mover`).
5. **Kinora is told.** The helper keeps the refs in the `turn` event, in the chat file. Before your
   words, Kinora's first message lists every numbered thing of the chat, a part with the middle of
   its box in mm, and says which ones this message is about (`chosenRefsText`).
6. **Kinora answers with the number.** It writes "@1" and a short name, never a path or
   coordinates unless you ask.
7. **The chat shows the mark.** Each "@1" in your words and in Kinora's shows as the number in a
   small round (`RefMark`). Point at it and its pin lights; click it and the thing shows in 3D. A
   path Kinora writes as code also turns into its mark and short name (`RefCode`).

The numbers stay the same for the whole chat, also in later turns, because every `turn` event
keeps them (`refsOf`).

## Commands and skills

Most engineers don't know how to word a request to an AI, so the chat's bar offers ready ones.
Type **/** and a list shows above the bar: the built-in commands first, then your own skills.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="diagrams/kinora-skills.dark.svg">
  <img src="diagrams/kinora-skills.light.svg" alt="Commands and skills: typing / lists the built-in commands and your saved skills; picking one writes it into the box and sending it starts a normal turn; when the same find-what-moves hint is asked three times in a week, Kinora offers to save it as a skill; Yes names and saves it in settings.json, Not now stops the offer on this browser">
</picture>

**The built-in commands** (`kinoraCommands` in `packages/schema/src/commands.ts`) are the same for everyone. What each one writes is in your language:

| Command | What it writes into the box |
| --- | --- |
| `/find` | `/find `. Send it as it is and Kinora finds everything that moves in the whole machine. Words after it are an optional hint, such as "the pallets ride on the top belt": they guide the search, never narrow it to one move |
| `/real` | "Make it move like the real machine, with real speeds and times. Ask me what you need to know." |
| `/check` | "Check that the cycle repeats cleanly, and fix every Wrong line." |
| `/fill` | "Ask me how many pallets or parts are in the machine at once, and add copies where the others wait." |
| `/views` | "Suggest views that show this machine at work, such as each station and the whole machine." |
| `/tour` | "Suggest a showcase tour that shows this machine at work, from the whole machine to each station and back." |

`/real`, `/check` and `/fill` are plain messages, not `/find`: they work on the cycle you have, with
the step tools, and each change waits on a change card. `/views` is a plain message too: Kinora
answers with `suggest_views`, and you add the views you want from the card in the chat. A view can
also cut the machine, to show what a guard hides: its preview shows the cut, and the view keeps it.
`/tour` is the same: Kinora reads `tour_guide`, how to film any machine and where each product
stands as each step starts, then answers with `suggest_tour`, and its card in the chat plays the tour
from any shot. **Use tour** adds it to your tours and opens it, and Undo takes it away again.
To change a tour you have, open it on the timeline and use plain words, such as "make shot 6 closer" or "walk in from the front": Kinora
reads its shots, changes only the ones it needs, and each change waits on a change card.
Picking a command only writes its words into the box, so you can add to them or change them before
you send.

**`/find` or plain words?** Both may describe a motion, such as "the stopper rises, the pallet
arrives, then the pop-up lifts it":

- **After `/find`**, the description guides a whole new proposal: everything that moves, and a first
  draft of the cycle shaped by your words. It comes as a draft you review, and your approved steps
  stay as they are.
- **Without `/find`**, once you accepted a cycle, Kinora changes only the steps it needs with
  `change_steps`, and each change waits on a change card.

**Your skills** are hints you keep, to ask again. A skill is a name and a hint (`Skill` in
`packages/schema`), such as `/belts-run-right`. Picking it writes `/find` with its hint, so a skill
is always a whole find-what-moves run with your saved hint. It is only words: no code and no tools.

- **Only `/find` hints become skills.** A chat that started with a plain message, such as `/real`
  or your own words, is never offered as a skill.
- **How one is made.** When you start a chat with the same find-what-moves hint three times in a
  week, a note slides out from behind the bar: "Save as skill?" (`repeatedAsk` in
  `skill-words.ts`). It counts the chats on this computer, and the same words match whatever their
  case and marks.
- **Yes** names it from its first words (`skillName`) and saves it through `POST /api/skills`.
  The note says "Saved. Type / to use it."
- **Not now** never offers that hint again, on this browser.
- **Where they live.** In `settings.json` on this computer, for every workspace. **Settings › AI**
  lists them, each with a trash button that asks first (`DELETE /api/skills`).

Sending a command or a skill is a normal message: everything above about questions, proposals and
changes still holds. These skills are Kinemate's own saved hints. They are not Claude Code skills:
Kinora's Claude Code runs sealed, with none of your Claude Code skills, settings or plugins.

## When Kinora asks you a question

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="diagrams/kinora-ask.dark.svg">
  <img src="diagrams/kinora-ask.light.svg" alt="A sequence of a question: Claude calls ask_engineer; the tool box writes q1.question.json; the helper finds it and the page shows a question card; if you answer, the page posts it and the helper writes q1.answer.json; if you skip or 30 minutes pass, the answer is null; the tool box reads the answer and gives it to Claude">
</picture>

1. Kinora calls `ask_engineer` with the question, its options and the one it would pick
   (**Recommended**). Up to four questions can come as one set.
2. The tool box writes `q1.question.json` into the run folder and waits.
3. The runner finds the file within 250 ms and sends a `question` event.
4. The page shows it as a card: in the chat, or rising from the dock when the chat is shut. More
   than one waits as a stack.
5. You click an option, write your own words, or press **Let Kinora decide**. The page
   sends `POST ai/runs/<run>/answer` with `{ id, answer }`, or `answer: null` for a skip.
6. The helper writes `q1.answer.json`. The tool box reads it and gives Kinora your words.

With no answer in 30 minutes, the helper closes the question, and Kinora gets "No answer. Go with
your best evidence and say how sure you are." An answer you send after that is refused, and the page
says so. While a question waits, the run's 10-minute quiet clock stands still: it only counts time in
which Kinora itself does nothing.

When the run ends before you answered, such as when you press **Stop**, the card says "No answer:
the run ended first." and has no buttons any more. The same goes for a request to use a tool. Each
turn counts its questions from `q1` again, so the page keeps your ticks and words by the chat and
the turn too: what you left on one question never shows on another.

## When Kinora asks to use a tool (Ask first)

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="diagrams/kinora-permit.dark.svg">
  <img src="diagrams/kinora-permit.light.svg" alt="A sequence of Ask first: Claude Code asks the helper to use part_info; the page shows a permission card; you allow or deny; with allow, the tool runs and answers; with deny, Claude is told the engineer said no; the page gets a permitted event">
</picture>

With **Auto** (the default), the tool box's tools and the two web tools are allowed by name, so
they run without asking: they only read and ask. With **Ask first** in the bar, none is allowed by
name, so every tool use goes through the SDK's `canUseTool` in the runner:

1. The runner sends a `permission` event in plain words, such as "Looking at Stopper Rod".
2. The page shows **Allow** and **Deny**.
3. Your click sends `{ id, allow }` to the same answer route.
4. Allow lets the tool run. Deny tells Kinora "The engineer said no." Either way a `permitted`
   event closes the card.

## When Kinora hands in a proposal

A proposal never goes into your motion by itself. You review it first.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="diagrams/kinora-review.dark.svg">
  <img src="diagrams/kinora-review.light.svg" alt="A flowchart of reviewing a proposal: Kinora hands in a proposal, it is saved as proposals/p001 and plays as Kinora's draft with your approvals kept; you accept it all, approve it step by step, or ask Kinora again or change it by hand, which leads to another turn; what you accept or approve is saved into motion.json">
</picture>

1. **Saved, not used.** The helper saves each good hand-in as its own proposal,
   `proposals/pNNN/proposal.json`, with who ran it, the cost and every question with its answer.
2. **Kinora's draft plays.** The timeline says **Kinora's draft** and plays your motion with the
   proposal laid over it (`mergeProposal`). A step you approved stays as you approved it, unless
   you allowed the change: Kinora can't get past an approval.
3. **You choose how to take it:**
   - **Accept all** saves the whole draft as `motion.json` (`acceptProposal`, `POST …/motion` with
     `{ accept: "p001" }`). Its steps stay Kinora's guesses until you check them.
   - **Approve a step** takes only that step into `motion.json`, approved, with the steps it waits
     for (`acceptSteps`). Once every step is in, the draft is gone.
   - **Not yet.** Ask Kinora again in the chat, or change the cycle by hand. The next turn starts
     from the timeline as it is then.

Approving is also how you guard your work: Kinora may only move an approved step's start (see
[Steps you approved](#steps-you-approved)). The row's check on the timeline approves a whole row,
and **Approve step** on the step card approves one step.

## When Kinora changes your motion

Kinora changes only what is different, with `change_steps` and `change_group`, instead of handing in the
whole proposal again. One call may hold many steps and groups, and shows as one change card. Where the
change goes depends on whose the cycle is.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="diagrams/kinora-change.dark.svg">
  <img src="diagrams/kinora-change.light.svg" alt="A flowchart of a change: if the newest proposal is not accepted, the change becomes a new draft proposal you accept on the timeline; if it is, the tool box writes c1.change.json, the helper builds the change; when Ask before is on and the step is not allowed yet, a change card waits for Accept or Reject; an accepted change goes through changeMotion, which writes motion.json and check.txt; the answer goes back to Kinora with the check">
</picture>

- **While Kinora's draft waits** (you haven't accepted the newest proposal), the change goes into
  a new draft. You see it on the timeline as Kinora's draft and accept it like any proposal.
- **Once the cycle is yours** (`motion.json` took the proposal), the tool box writes
  `c1.change.json` and waits. The helper builds the change on the motion as it is now
  (`kinoraChange`) and adds a `change` event with each step before and after.
- **Ask before Kinora changes the motion** (Settings › AI, on by default) makes the change wait on
  a card with **Accept** and **Reject**. The timeline and the 3D view play it while it waits.
  Accept sends `{ id, accept: true }`. With the setting off, the change goes in at once.
- **The one change path.** An accepted change goes through `changeMotion`, in the module's queue,
  so it never runs at the same time as your own edits. A step whose start alone moves keeps who set
  it; any other step becomes Kinora's, with its reason.
- **The answer.** The helper writes the new `check.txt` (what holds what, with a Wrong line for
  each problem) and puts it in the answer, so Kinora sees at once if its change broke the cycle.
  A rejected change tells Kinora not to make it again, but to ask.
- **Undo.** Every applied change is a line in the chat with **Undo**, and **Undo all** takes back
  every change of the chat. Undo refuses when you changed that step since, so none of your own
  edits is lost.

Parts to see through (`propose_see_through`) take the same path but never ask: they only show on
the step's card, with **Accept** and **Remove**.

### Steps you approved

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="diagrams/kinora-approved.dark.svg">
  <img src="diagrams/kinora-approved.light.svg" alt="A flowchart for an approved step: if only its start moves, the usual change path runs; otherwise the tool box refuses in words, Kinora asks with ask_to_change_approved, and an Allow / Deny card waits; Deny keeps the step; Allow lets change_steps run again with the step named in allowed, through the same path">
</picture>

A step you approved is yours. This is checked in code, in the tool box and in the helper, not
only in Kinora's instructions:

- Kinora may move its start. Anything else is refused in words, and nothing is written.
- To change it anyway, Kinora calls `ask_to_change_approved`. It is a question with exactly
  **Allow** and **Deny**, shown under "Kinora asks first" with the tag "Approved step". A change
  that can't be made, such as a slide past its travel, is refused before you are asked.
- **Allow** lets that one change through, for this run. Only the tool box writes the step into
  `allowed`: Kinora can't write it itself.
- **Deny**, or no answer, keeps the step as it is, and Kinora skips it.

## Taking control back

You can stop Kinora or take back what it did at any time. Only the window that builds the module
can do these.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="diagrams/kinora-control.dark.svg">
  <img src="diagrams/kinora-control.light.svg" alt="Four ways to take control back: Stop ends the run, and the chat goes on next turn; editing a message cuts the chat there and starts a new session from the kept turns; Undo and Undo all put Kinora's steps back, refused if you changed them since; changing the cycle yourself rewrites the check, which Kinora reads on its next call">
</picture>

| You | Route | What happens |
| --- | --- | --- |
| **Stop** | `DELETE ai/runs/<run>` | The run ends `stopped`: open tools close, Claude Code ends, the usage and the chat are saved. Your next message goes on in the same chat |
| **Edit** a message you sent, then Send | `POST ai/runs` with `from` | Kinora stops if it works. The chat is cut at that message, and a new Claude Code session starts from the turns before it, so Kinora really forgets what came after. The motion stays as it is, and a proposal handed in after that message stays the module's newest |
| **Rewind to here** on a message you sent | `POST ai/chats/<chat>/rewind` | Kinora stops if it works. The machine goes back to just before that message, and the chat too unless you keep it. The work of now is kept first, so **Undo rewind** on the chat's "Rewound" line brings it all back. See "Rewinding" in [ai-runs.md](ai-runs.md#rewinding) |
| **Undo** on a change, or **Undo all** | `POST ai/chats/<chat>/undo` | The helper puts each step back as it was before Kinora's change, in one write. It refuses in words when a step changed since, so your own edit is never lost |
| **Change the cycle** yourself while Kinora works | `POST …/motion` with `changes` | Your edit goes through the same queue as Kinora's. The helper rewrites `check.txt` (`motionChanged`), so Kinora's next change or `cycle()` sees it, and the next turn starts from the timeline as it is |

While a change card waits for you, the timeline plays the change and you can't edit the cycle,
so the change and your edits never cross. Kinora's cursor, a lime pointer on the timeline, acts
each change out; a click or Escape skips it.

## How a run ends

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="diagrams/kinora-life.dark.svg">
  <img src="diagrams/kinora-life.light.svg" alt="The life of a run: starting, then working, which may wait on you while the clock stands still; it ends when Claude is done, it is stopped, the lock is lost, or a limit or a failure ends it; ending closes the tools and ends Claude Code, then the run is saved and its folder deleted; if the app closes, the tool box ends Claude Code after 30 seconds with no new beat, and the next start cleans up">
</picture>

| End | When |
| --- | --- |
| `done` | Kinora finished |
| `stopped` | You pressed **Stop**, or edited an earlier message while Kinora worked |
| `lock-lost` | This window no longer builds the module. A proposal handed in after that is not saved |
| `time-limit` | Kinora did nothing for 10 minutes: no words, no thinking and no tool use. A busy run never stops for time. Time spent waiting for you doesn't count |
| `spending-limit` | The run passed the spending limit in Settings (US $2 unless you change it) |
| `plan-limit` | Your plan's usage limit was reached |
| `failed` | Anything else, such as a tool box that didn't connect |
| `app-closed` | Kinemate quit or crashed during the run |

Every end closes the tool uses still open, ends Claude Code and the tool box, and sends one `end`
event with the time and the cost. The helper then waits for the last proposal and change to be
saved and the chat's last line to be written, adds a line to `usage.jsonl` and deletes the run
folder.

**If the app dies.** Claude Code would keep running and spending. So the helper writes Claude
Code's process number into `beat` every second, and the tool box watches it: after 30 seconds with
no new one, or once the file is gone, the tool box ends Claude Code, then itself. When Kinemate starts again, it writes
the usage line of the run that was left and deletes its folder. The chat goes on: its next turn
resumes the same Claude Code session.

## Where to look in the code

| What | File |
| --- | --- |
| Routes | `apps/web/src/app/api/workspaces/[id]/modules/[module]/ai/` |
| The run on the helper: lock, chat, proposals, changes, Undo | `apps/web/src/server/ai-runs.ts` |
| The run folder, the heartbeat, the waiting clock, permissions | `packages/ai/src/run.ts` |
| Starting Claude Code, `canUseTool` | `packages/ai/src/claude/run.ts` |
| Claude Code's messages as events | `packages/ai/src/claude/reader.ts`, with the tool words in `packages/ai/src/tools.ts` |
| Kinora's instructions and its first message | `packages/ai/src/run-prompt.ts`, `packages/ai/src/timeline-text.ts` |
| The tools | `apps/toolbox/src/kinemate_toolbox/` |
| The page: following a run, the cards | `apps/web/src/components/motion/use-run.ts`, `answers.tsx`, `ask-card.tsx` |
| Commands and skills | `packages/schema/src/commands.ts`, `apps/web/src/components/motion/prompt-bar.tsx`, `skill-words.ts`, `skills.tsx`, `apps/web/src/app/api/skills/route.ts` |
| Numbered refs: numbers, marks, chips, pins | `apps/web/src/components/motion/refs.ts`, `ref-mark.tsx`, `land-chip.ts`, `packages/viewer/src/pins.ts` |
| The shapes of the files and events | `packages/schema/src/ai-run.ts` (`ToolboxQuestion`, `ToolboxAnswer`, `ToolboxChange`, `RunEvent`) |

The diagrams are drawn with the diagram-design skill. Each one has a light and a dark SVG in
`docs/diagrams/`, and the page shows the one that fits your theme.
