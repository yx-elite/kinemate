# Motion

A module's motion lives in one file, `motion.json` (the `MotionFile` shape in
`packages/schema/src/motion.ts`). The timeline, the player, the cycle time and Kinora all read it.
Only the module's builder writes it (`changeCycle` in `@kinemate/workspace`).

## Where it comes from

**Detect motion** hands in a proposal: belts, moving groups, stations, and a first draft of the
cycle. `mergeProposal`, with nothing saved yet, turns it into the first `motion.json`. Every step
starts as Kinora's (`by: "kinora"`), with its reason and its time marked as a guess, and moves with
the `smooth` profile.

## Several cycles

Many machines run more than one cycle, such as Normal, Reject and Cleaning. The belts, groups and stations are
the machine, so all cycles share them. Each cycle has its own `steps`, `target` and name, and the proposal its steps came from:

```json
{ "format": 2, "belts": [], "groups": [], "stations": [],
  "cycles": [{ "id": "c1", "name": "Normal", "steps": [], "target": 12 }, { "id": "c2", "name": "Reject", "steps": [] }] }
```

- **The first cycle is the main one.** It shows wherever nobody picked one. A cycle without a name shows as
  "Cycle 1", by its place.
- **The `id` names a cycle as long as it is there.** It stays when the cycle gets another name or place, and is
  never used again.
- **A module with one cycle stays in format 1**, with its `steps` at the top of the file, so Kinemate 0.1.0 still opens it.

**The code works on one cycle.** The timeline, the player, the checks and Kinora get a `MotionFile`: one cycle with what
moves in it. Two functions in `packages/schema/src/cycles.ts` are the only ones that know how the cycles lie in the file:
`cycleOf` takes one out, and `putCycle` puts it back and leaves the others alone.

**One place writes a changed cycle:** `changeCycle` in `packages/workspace/src/motion.ts`. It reads the file, changes the
one cycle, puts it back, checks all of them and writes the file once. So a change of Reject can't lose Normal. A change that
takes away a belt or a group another cycle still uses is refused, and nothing is written. A save, a restore, an update and a
rewind never take a cycle out: they copy or carry the whole file.

**The list of cycles** changes through `changeCycleList`: add, remove, name, and another place in the list. No step of any
cycle changes with it, but by the changes of single cycles that an undo sends along. The first place is the main one. `cyclesBetween` gives the changes from one list to another, for undo and redo.
The last cycle can't go, and a module has at most 20.

**A proposal for one cycle** (`mergeInCycle`) may leave out a belt, a group or a station that only another cycle uses. It then stays
(`keepNeeded`), and the other cycle plays as before. `neededBy` says what a cycle uses, to the end of each chain: what its steps move, what
moves along with that (a pallet on the belt, a slide on the arm, a pulley, the rest of a pinned loop, all a lift can take), what starts away from
the drawing, and what holds these. One whose parts now move with something else can't stay: the two would pull at the same parts. When a
step of the other cycle names it, the proposal is refused, and the message names the cycle.

**Kinora works on one cycle at a time**, the one that was open as you sent the message. A `proposal.json` says which one it is for
(`cycle`, in format 2; format 1 is for the first cycle), and waits for you only there. A draft in Normal stays when
Reject gets one. A cycle can't be removed while she works on it. See "A machine with several cycles" in
[ai-runs.md](ai-runs.md).

**Each cycle has its own tours**, in `look.json`: a tour says which one it is for (`cycle`), and without that it is for the
one a module starts with. `toursOf` gives those of one cycle. They go as their cycle goes, and come back with it. `look.json` is in
format 2 only while another cycle has tours of its own (`asLookFile`). See "The showcase tour".

Each cycle has its own stamp (`motionStamp`), so an edit of one is not refused because someone changed another.

**On screen** the cycles are the last row of the timeline (`timeline/cycle-strip.tsx`), 28 px high, and 36 px for a
finger, with 32 px to touch. It is there only with two cycles or more, also while the timeline is folded.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="images/cycles-dark.webp">
  <img alt="The motion timeline of a rotary assembly machine. Its last row, Cycles 3, has Normal, Reject and Service, each with its time. Reject is open" src="images/cycles-light.webp" width="100%">
</picture>

- **The second cycle** starts in the card of the **cycle time**: **New cycle**, then a copy of the open one, an empty one, or
  **Ask Kinora**, which makes an empty one and begins your message about it. Later ones come from the **+** at the end of the row. A new
  cycle opens at once, with its name to type over. A copy takes the steps and the target, not the tours: its tour is made from its motion.
- **Click** a cycle to open it. Whoever only watches can do this too, and it saves nothing: the address holds the open one
  (`?cycle=`), and the other pages of the module keep it (`useOpenCycle`). It starts at 0 s, with no step chosen.
- **Drag** one to another place with the mouse, or **double-click** it to rename it. Its menu (right-click, a long press, or on the open one
  the arrow, Enter or Space) has the same and **Duplicate**, **Set as main** and **Delete**. Delete asks first, and takes the tours of
  the cycle along. A swipe scrolls the row and never moves a cycle.
- **The chat** lets go of the steps and shots you chose for a message as you open another cycle, also when you edit an older message: a
  copied cycle has the same step ids, so Kinora would get another step. The parts and groups stay.
- **What rests in this cycle** stands folded under **Not in this cycle** at the end, because every cycle shares the belts and groups.
- **Undo** goes through the changes of all cycles in the order you made them, and opens the one it changes. The page keeps
  the whole `motion.json` (`use-motion.ts`), and `savesBetween` says what to send. It all goes in one save, to the `cycles` route, so an
  undo is made whole or not at all. A window that closes sends what still waits the same way.
- **A change of Kinora's** that waits opens its cycle once, so you see what you answer.

The Overview and a module's details list the cycles too, and play the one you click. A tile says how many there are.

Three tests hold on to this, on a machine with three cycles: `cycles.test.ts` in `packages/workspace`, `cycles-kept.test.ts`
in `apps/web`, which tries every route of the helper, and `rewind.test.ts` for Kinora's changes. After each change the other
cycles must be the same to the byte.

## Steps

A step does one of three things:

- `move`: a group goes to `to` (mm for a slide, degrees for a turn, from its start).
- `run`: a belt runs for its time, and carries what is on it to the next station ahead, or to the
  station `to` when it names one.
- `pass`: a carried thing passes to a new holder (see "What the machine carries").

When a step starts:

- `{ "first": true }`: at the start of the cycle, plus the wait if it has one.
- `{ "after": "s1", "wait": 0.2 }`: when step `s1` ends, plus the wait.
- `{ "with": "s1" }`: when step `s1` starts, plus the wait.

A step you approved carries `approved: { "by": "Ana", "at": "<ISO time>" }`. Files from before
approvals have no such field and stay valid.

A step may carry `seeThrough: { "parts": [...], "why": "...", "accepted": false }`: parts Kinora
named that hide its move, such as a guard over a pop-up (`propose_see_through`). Once you accept
them (`accepted: true`), they turn see-through while that step plays, in the same grey glass as
the chat's see-through, and solid again after it. Meanwhile they stand in for what the chat looks
through, which shows again after the step. Files without it stay valid.

Steps never wait for each other in a loop, and two moves of one group never run at the same time:
the group can't go two ways at once. Moves of different groups may run together. `motionProblems`
says, in plain words, what doesn't fit together, with the same checks as a proposal
(`proposalProblems`), and parsing refuses such a file.

## What the machine carries

A carried group is one thing the machine carries, such as one pallet or one workpiece. Something
always holds it: a belt, a slide or turn, another carried thing, the ground (`"ground"`: it stays
where it is), or it is out of the machine (`"away"`: out of sight). `on` says who holds it as the cycle starts; left out,
it is the ground. Who holds it changes as the cycle plays, in three ways, and the thing keeps its
place each time, so it goes on from where it was left:

- **A belt's run** carries what is on the belt as the run starts. A thing that comes onto the belt
  while it runs, set down by a lifter or passed to it, rides the rest of that run. A thing that is
  lifted off the belt stays where its lifter holds it.
- **A slide or turn that carries** has `carries: { "from": 10 }`: how far along its travel it meets
  what stands on it. A pop-up with 10 mm of free travel under its pallet lifts the pallet from
  10 mm up. On its way back it leaves the pallet at 10 mm, on what held it before (the belt), and
  goes on alone. So the pallet sits on the pop-up while it is up, and on the belt once it is down,
  and the belt's next run carries it on from there. It carries only what it reaches then: a thing
  whose box stands over it, ahead of it along its axis, within 50 mm. When the drawing shows the
  pop-up up with a pallet on it, the cycle starts with the pop-up holding it.
  A pop-up that rests flush under its pallet meets it at 0, right where it rests. The pallet is the
  belt's until the pop-up goes up, and again once it is back down. A jaw that stops right where it
  meets its part, at the end of its stroke, holds it from there until it opens.
- **A slide or turn that pushes** has `carries: { "from": 20, "way": "pushes" }`. It takes what it
  reaches at 20 mm on its way out, the same way, and keeps it while it goes further out, over
  several moves too. The moment it starts a move back, it lets go: the thing stays right where it
  was pushed, on what held it before, and goes on from there with that belt's next run. A pusher
  or an ejector works so. `way` left out is `"lifts"`, the first kind, so older files keep working.
  A group that a pin or a belt moves lifts and pushes the same way, such as a piston on a crank.
- **A pass step** hands a thing over as the step starts: `{ "do": "pass", "thing": "pallet-1",
  "to": "gripper" }`. To a slide or turn, it then moves with it (a gripper, a clamp, a vacuum
  cup); to a belt, the belt's runs carry it; to `"ground"`, it stays put. To `"away"`, it leaves
  the machine: it fades out where it stands over the step's time. A pass from away brings it back, and
  `at` names the station it appears at (its middle goes to the station, turned as drawn). This is
  how a pallet goes from the end of one belt to the start of another.

A slide or turn can be mounted on another one: `on: "lift"`. It then moves with it, as a gripper
on its lift on its carriage does, and what it holds moves with both.

**A belt can be mounted on a slide or turn too**, such as a short conveyor section on a lift:
`on: "lift"` on the belt. The checks refuse a belt on anything else. The belt moves with its lift,
and so does everything on it. When it runs, it carries along its own direction, turned the way the
lift turned it. Its stations are written where the drawing shows them on the belt, and they move
with it: when the lift is down, a run takes the pallet to the station as it is down there, and a
pass `at` that station brings a thing in there. Going from one belt to another is still a pass
step: nothing hands a thing over by itself. `placesOf(...).at(t)` gives each mounted belt, by its
id, the move of what it is mounted on, so the 3D view moves the belt's own parts with it.

**A carried thing can hold another one.** A workpiece rides on its pallet, and a cap pressed onto a
housing moves with the housing. Then the workpiece's `on` is the pallet, or a pass step hands it
`to` the pallet. It goes wherever the pallet goes: when a pop-up lifts the pallet, or a belt carries
it, or a gripper takes it. It shows no more than the pallet does, so a part on a pallet that left
the machine is out of sight too. A carrying slide or turn and a belt's run only take things that no
other carried thing holds, and what those hold comes along. A thing and what holds it are never
named as two things in one place. A thing can't hold itself, and the checks refuse things that hold
each other in a loop. A pass that would close such a loop as the cycle plays leaves the thing on
the ground, where it is.

Each pallet is its own carried group, so each can stand at its own station. With several things
on one belt, a run carries each to its own next station.

`placesOf(motion, boxes)` in `packages/schema/src/places.ts` works all of this out: every group's
move at any time, who holds each carried thing over the cycle (`held`), how much of it shows, and
the things the steps bring to stand in the same place (`clashes`: two boxes more than 10 mm into
each other as a step ends, unless the drawing shows them so).
It is the one sum the 3D view, the timeline and Kinora read, so they always agree. `boxes` are the
groups' boxes as drawn, in mm: the 3D view measures them from the model, and the helper takes them
from the part list (`boxesOf`). Without a box a thing still changes hands by a pass step, but no
belt and no carrying slide moves it.

On the timeline, each carried thing has a row under **Carried**. Its pass steps are its bars, and
the name of who holds it is written along the row from when they take it. Add a pass with the "+"
on its row. In a pass step's card, **Passes to** lists the belts, slides and turns, the other
carried things, the ground and away; a pass to a carried thing reads "Part goes onto Pallet 1". A
move's card also shows what its group is mounted on, and what it carries: **None**, **Lifts**
or **Pushes**, with **Contact at** under it. Both hold for the group in all its steps. A run's
card shows what its belt is mounted on the same way.

## Real speeds, start places, endless turns and copies

Four more fields make the cycle move like the real machine. Each is optional, so older files keep
working.

- **A belt's speed** (`speed`, in mm/s, on the belt). A run then carries each thing at that speed,
  and the thing waits at its station once it gets there, while the run goes on. Without a speed, a
  run takes each thing to its next station in exactly the run's time, as before. A run too short
  for the way at that speed leaves the thing short of its station. The run's card has a **Speed**
  row.
- **Where a slide or turn starts** (`startsAt`). The drawing shows a stopper down, but in the real
  cycle it starts up: `startsAt: 20` starts the cycle there. A move then goes from there, and the
  checks refuse a start past the travel. It changes the cycle, never the STEP file. The move's card
  has a **Starts at** row.
- **A turn that spins** (`spins: true`), such as an index table. It has no end stop, so a move may
  go on past 360 degrees, and its travel is not checked. A table that turns one station each cycle
  ends one station on: since the stations look the same, the cycle still repeats cleanly.
- **A pulley that turns with its belt** (`drivenBy: { belt, diameter }`). It turns 360 degrees for
  each π × diameter mm its belt runs, so it never needs steps of its own, and the checks refuse a
  move step on it. The belt needs a speed.
- **A pin** (`pinnedTo: { group, at }` on a slide or turn). A point of one group, `at` in mm as
  drawn, stays joined to the same point of another, such as a cylinder's rod end on its lever. The
  pin closes a loop of three slides and turns, found by walking each side's `on` chain to where
  they meet: for a cylinder on a swivel flange, the rod (a slide on the body), the body (a turn
  about its pivot pin) and the lever (a turn about its shaft). A crank, its rod and a piston, and a
  four-bar, are the same. The loop must move in one plane: every turn about one axis, every slide
  across it. One group of the loop, the driver, has steps (or `startsAt`, or `drivenBy`); the other
  two have none, and the pin moves them. `linkage.ts` works out where they stand: it starts from
  the drawing, where the loop is closed, and walks the driver along 1 mm or 1 degree at a time,
  solving the loop each time, so it keeps the way the drawing closes it and never flips to the
  other. A driver that spins must close the loop all the way round. The checks refuse a pin to
  nothing, a loop of more or fewer than three, a loop out of one plane, two drivers, and a group in
  two loops. Where the loop comes apart, or the pin takes a group past its travel, `placesOf` says
  so in `pins`, and Kinora reads it as a "Wrong:" line. A rod or coupler that turns all the way
  round on its crank spins.
- **Copies of a carried thing** (`copies: [{ id, name?, at, on? }]` on the carried group). The real
  machine holds five pallets, the drawing one. Each copy is drawn from the original's parts, starts
  at its station `at` (its middle goes there), and is held by `on`, else by what holds the original.
  From then on it is a carried thing like any other: belts carry it, pass steps hand it over, steps
  can name it, and its own row shows on the timeline. A copy's name reads "Pallet (copy 1)" unless
  it has its own. Copies share the ids of groups and belts, so each id is used once.

`placesOf` works all of these out, so the 3D view, the timeline and Kinora agree. In the 3D view a
copy is drawn solid where its holder takes it, like the original (`fading.ts` draws it from the
original's pieces).

**The check.** `checkText(motion, parts)` in `packages/ai/src/timeline-text.ts` says what holds
what as the 3D view plays it, one line each, with a line that starts with "Wrong" for each thing
that can't be right: two things in one place, or a slide or turn that ends the cycle somewhere
other than where it starts, so it would jump as the cycle starts again. Carried things, spinning
turns and driven pulleys are left out of the jump check. Kinora gets it after every change (see
[ai-runs.md](ai-runs.md)).

Not yet: things that wait for each other.

## The sums

`timing(steps)` gives each step's start and end, the cycle time (the latest end), and the
**longest chain**: the steps whose times add up to the cycle time, first to last. Speeding up any
other step doesn't shorten the cycle. A "with" step starts with another, so that other step's own
time is not on the chain. 300 steps in a row take well under a frame (a unit test checks it under
16 ms).

## How a move goes

A move's **profile** says how it speeds up and slows down: `air` (leaves fast, cushioned at the
end: 10% of the time speeding up, 30% slowing down, on straight ramps), `smooth` (40% and 40%, on
S-curves), `even` (one speed, **Constant** on screen), or your own shares (**Custom**). In between it keeps
its top speed. Your own profile may also say how `soft` its ramps are, from 0 (straight, the default)
to 1 (a full S-curve, as a servo drive makes: each ramp starts and ends gently). A soft ramp takes the same time and
reaches the same top speed; only the fastest speed-up grows, by half for a full S-curve. A free
curve with points anywhere is left out on purpose: a real cylinder or drive is set by these few
numbers, and so is a PLC program. `along(u, profile)` gives how far along the move is at `u` of its
time, from 0 to 1; `speedAt(u, profile)` its speed there as a share of the top speed;
`moveSpeeds(distance, time, profile)` gives its top speed and how
fast it speeds up, for sizing a motor.

## Accepting a proposal

On the Motion page, while the newest proposal from Kinora is not the one you accepted, its draft
cycle plays (`mergeProposal`, see below) and the timeline says **Kinora's draft**. **Accept all**, in the
window that builds, saves everything it found as `motion.json`: its belts, groups and stations, and
its steps as Kinora's guesses (`acceptProposal` in `@kinemate/workspace`, through
`POST …/modules/<module>/motion` with `{ accept: "p001" }`). After that the saved motion plays. A
newer proposal plays as a draft again until you accept it. Restoring a version or updating to a new STEP
file ends the draft too: a proposal from before that never plays over the motion you brought back or carried over,
and can't be accepted. **Rewind to here** in the chat ends it as well, but a draft that waited at that message waits
again (see [ai-runs.md](ai-runs.md#rewinding)). A plain import of a STEP file ends no draft (see "Versions and restore" in
[workspace-files.md](workspace-files.md#versions-and-restore)).

The draft is always the saved motion with Kinora's proposal laid over it (`mergeProposal`): a step
Kinora left as it was keeps your times, profile and approval, and an approved step it changed or
left out without your yes stays as you approved it. Accept all saves that same draft, so it never
undoes an approval. `fromProposal` names the proposal once the motion is all of it; while you
accept step by step it is left out.

You can also accept one step at a time: approving a step of the draft takes it into `motion.json`,
approved, with the steps it waits for (unapproved), so it never waits for a step that isn't there
(`acceptSteps`). Once every step of the draft is in, the draft is gone.

## After an update to a new STEP file

An update puts the motion on the parts of the new file (see "Keeping your work" in
[geometry.md](geometry.md)). What only you can tell, such as whether a longer cylinder also goes
further, or where a gripper must stop once the nest it takes from moved, is a question with a suggested
answer. A step that ends somewhere else after an answer loses its approval. If you update without an
answer, the motion has the suggested one, and the question stays in `toCheck` until someone checked it.
Files without it have nothing to check.

The change `{ "change": "toCheck", "toCheck": [...] }` puts the questions that are left there, and
undo brings one back. A question goes away by itself when Kinora's next proposal, taken whole, no
longer has the thing it is about. A later update gives its parts their new names, and asks the same
question anew only when something changed again.

With several cycles, a question about what moves, such as a new travel, is asked once for all of them. Where a slide or
turn must stop is about the steps, so each cycle asks for itself (`askReach`) and keeps the question in its own `toCheck`. Its id ends
with the cycle (`cycleAsked`), and the compare page says its name.

## Approving steps

You approve the cycle step by step, so Kinora can't change what you checked.

- **The row's check**, at the right end of each row on the timeline, approves every step of the row,
  or takes them back once all are approved. A row with only some approved shows a dash. A step that
  is approved already keeps who approved it, and when.
- **Approve step**, at the foot of the step card, approves one step.
- The check draws itself in white on a dark dot in about 300 ms (none when the computer asks for
  less motion). An approved bar carries a small quiet check.
- A second click takes the approval away, without asking.

Each approval is a change like any other, so Undo and Redo cover it. When you change an approved
step's time, profile, travel or what it moves, it loses its approval and the check goes out
(`editStep`). Moving only its start (a drag, its start rule, its wait) keeps it.

Kinora may move an approved step's start, but nothing else, and it may not remove one. Nor may it
change the axis, the origin or the travel of the group an approved move moves: the step counts on
them. The tool box refuses any other change in plain words, unless you allowed it (see
`docs/ai-runs.md`). Your Allow counts for the approval you saw: approve the step again, and Kinora
must ask again. The rule for a whole draft is `approval_problems` in
`apps/toolbox/src/kinemate_toolbox/cycle.py`, checked against the cases in
`packages/schema/test/approval-problems.json`. The helper holds to approvals too, in `mergeProposal`
and `kinoraChange` (`packages/schema/src/motion.ts`).

## The timeline

It crosses the whole foot of the Motion page, under the panels at both sides, and is a card of its own
while the panels float (`components/motion/timeline/`). Drag its top edge to make it taller, or fold it
to its bar; this browser keeps both. The 3D view frames the machine in the free part above it, and the
view cube, the tools bar and the chat's bar move up out of its way.

- **The bar:** to the start, Play and Pause, **Next step** (plays the next step and stops at its end),
  **Loop**, **Pause after each step**, the speed (a menu, 0.25× to 2×), the time, and what the
  chosen step does and when. At its right: **Critical path** (kept in this browser), which makes the steps on
  the longest chain stand out, **Show dependency lines**, the cycle time, **Timeline** or **Steps**, and
  the zoom. A tag says how many steps Kinora's draft or change has.
- **Find a part**, over the names, keeps the rows whose name or parts match.
- **The rows:** the belts first, then each station with the groups nearest to it (by the group's middle as
  drawn, which the 3D view measures), then the groups near none, then **Coupled pulleys** (pulleys that only
  turn with their belt), then **Carried**. Joints mounted on each other three deep or more, such as a robot's,
  stand together under a heading of their own, with short names. A heading folds to one line that shows all
  its steps, small. **Carried** starts folded when it holds more than 8 things (`timeline/rows.ts`).
- **Each row has its own colour**, so a glance tells its steps from its neighbour's: six hues taken in turn, in
  the order of the motion file, so a row keeps its colour when rows trade places. Carried things are grey,
  and a pulley wears its belt's colour. The colours say which row, never good or bad. In front of a
  name stands an icon of what kind of move it is, in the text colour, after it where a slide or turn stands now.
  While the cycle plays, the icon of a row that moves turns into three rows of small dots in the live colour, which
  move in a wave, and back when the row stops.
- **The bars:** one for each step, with why it moves when Kinora's reason is short, such as "Swing to L3 P1",
  else its first words, else where it goes: the longest that fits, or beside the bar when none does. A step
  that runs fills up to the playhead, a step played is stronger than one to come, and the chosen one has an
  edge in the live colour. A dashed line runs from a step to the next one on its row while the row waits.
- **Point at a bar** to read what it is, and to see the lines from the step it waits for and to the steps it
  starts. **Click it** to open its step: its parts are marked in 3D and the playhead goes to its start. The lines
  of the chosen step stay, thin elbows with round corners in the colour of the step they start
  (`timeline/link-shape.ts`). While the cycle plays, the line that starts a step draws itself from the step
  before it, and then a small light runs along it. No glow.
- **Rounds:** when a section does the same over and over, such as a robot that places one carton after another,
  its heading names each round and counts its steps: "Round 3 · L1 P3 7/19". They are read from Kinora's reasons.
- **The ruler:** click or drag along it to move the playhead. Past the end of the step that **Next step** plays, it
  stops there. The time stands over the playhead in a small chip.
  It has a number at each longer mark, a mark where the cycle ends, and a faint dotted line down the rows.
- **The strip over the ruler** is the whole cycle, small, with a window round the part in sight. Drag the
  window to go elsewhere, or its ends to zoom, or press beside it to jump there (`timeline/overview.tsx`).
- **Zoom:** a long cycle opens zoomed in, so its words can be read, and goes along with the playhead; a short one
  opens whole. Zoom with the buttons, a pinch, or Ctrl or ⌘ and the wheel, round the pointer. **Fit the whole
  cycle** shows it all.
- **Steps:** the same cycle as a numbered list, in the order the steps start: the steps that run now
  lit, those done ticked. While it plays the list goes along, until you scroll away yourself. On a phone the
  dock holds only this list.
- **Keys**, anywhere on the page but in a text field: Space plays and pauses, the arrow keys go to
  the start of the step before or after, and Home goes to the start of the cycle. A control that takes an
  arrow key itself keeps it. "?" lists every key of the page.

While the cycle plays, nothing on the timeline is laid out again: the playhead, the fills, the scrolling rows and
the strip's window are moved by transform, outside React. React draws only the rows whose steps start or end,
and only what is near the view.

## Changing the cycle

Once you accepted a proposal, the window that builds can change the cycle on the timeline:

- **Drag a bar** to move its step. It snaps to the start of the cycle, to the start of another
  step (starts **with** it) or to its end (starts **after** it). Dropped anywhere else, it waits
  after the latest end, or with the latest start, before it, in 0.05 s steps (`startAt` in
  `timeline/layout.ts`). A step never snaps to a step that waits for it.
- **Pull a bar's right edge** to change its time, in 0.05 s steps.
- **Shift and an arrow key** moves the chosen step 0.05 s earlier or later.
- **The step card**, in the details panel (called Step here) while a step is chosen. At its top: what
  moves, Kinora's reason when it is short, what the step does and when in the cycle, from where the
  group stood before: "Extends 0 → 25 mm", "Turns 0° → 90°" or "Runs forward to Station 1". Then when it starts
  (**First**, **After** or **With** a step you pick from a menu), how long it waits, its time, how far
  it goes and its top speed, two in a row, and its profile. **Dependent steps** lists the steps that wait for
  this one, and a click on one chooses it (`timeline/step-facts.ts`). Settings of the group itself, such
  as what it is mounted on, stand last under "Group, all steps". An **est.** mark
  stands on a time Kinora guessed: confirm it with the tick, or type your own. What is in the card
  fades softly from one step to the next, and the card stays where it is.
- **The speed graph**, in the card: speed over the move's time, on a faint grid (quarters of the
  top speed, and even times), with the top speed over the line and the times where the move stops
  speeding up and starts slowing down under it. While the step plays, a live line and dot run over
  it. Drag a corner to set how long the move speeds up or slows down for (**Custom**). The corner follows the pointer with no
  steps and lands on a hundredth of the move; an arrow key moves it by a twentieth. A click on it, or
  a drag of the other corner, leaves its number as it is. **S-curve**,
  under the graph, bends both ramps from straight lines to S-curves. The part you change
  lights up in the live colour (lime in dark mode; carbon with a lime heart in the corner's dot in
  light mode) and shows its share of the move. A profile you choose, or an undo, glides in
  (`timeline/profile-graph.tsx`).
- **Chat with Kinora**, at the card's foot, opens the chat with the step as a chip above the box
  ("Stopper 1: Extends 0 → 25 mm"), so you say what to change in your own words. Do it on more
  cards to chat about several steps; the cross on a chip takes it off. The message carries the
  steps, and Kinora is told to change only them, with its step tools (see
  [ai-runs.md](ai-runs.md#changing-single-steps)).
- **Transparent during this step**, in the card, when Kinora named parts that hide the step: the
  parts, its reason, and **Accept** and **Remove**.
- **A step's arrow in 3D:** while a step is chosen, a see-through lime arrow on its group shows which
  way it moves and how far: a straight arrow for a slide, an arc for a turn (`move-arrow.ts` in
  `@kinemate/viewer`). A turn about its own middle, such as a table, goes round just outside its
  parts. On a group mounted on another, it stands where the mount has it as the
  step starts, such as on a lift that is up.
- **Add a step:** every moving group has a row, also with no steps. Point at a row and a quiet **+**
  shows at the playhead; click it, or double-click the row's empty space, to add a step there. A
  slide goes to its other end (down to full travel, up to 0), a turn to its other end, and a belt
  runs. It takes 0.5 s, starts after the step that ends nearest before it (with a wait), or first
  with a wait, and is yours, not approved. Its card opens at once.
- **Delete a step** with the trash in its card, or the Delete key. Steps that waited for it keep
  their place in time. Undo brings it back.
- **Cycle time**, on the bar, sets a target. The timeline shows it as a line and says how far over
  or under the cycle is.

A step you change is marked as yours (`by: "you"`), and a time you set is no longer a guess. Every
edit goes one way: a list of changes (`MotionChange` in `@kinemate/schema`: a whole step by its id,
a step added or removed, what moves, the proposal it came from, or the target), which the page
checks and shows at once, then saves through
`POST …/modules/<module>/motion` with `{ changes }` (`changeMotion` in `@kinemate/workspace`, under
the module's lock). Saves go one after another. If one fails, the page says why and reads the file
again. Each save names the motion it was made on (`on`, a fingerprint from `motionStamp`), and one
made on an older copy is refused, so a window that missed a change made in another window of yours
never undoes it. The page also reads the file again when its tab shows and when building moves to
or from its window. **Undo** and **Redo** put the cycle back the same way, as the changes between the two
(`changesBetween`). A step added or removed, an approval and Accept all are each one undo step of
their own, however quickly the next change follows.

An undo step holds the whole motion before and after it, so it is made only while the motion is as
the step left it. Once a teammate or another window of yours changed the motion, your undo steps
from before that are gone, and the buttons are off when nothing is left to undo. So Undo never takes
back their work. A change that was not saved is no undo step any more, and an Undo that was not
saved can be pressed again (`found` and `forget` in `use-history.ts`).

## Making a move by hand

When Kinora missed something that moves, make it yourself. On the Motion page, a part's menu (a
right-click on its row or in 3D, a long press on a touch screen, or the row's "...") has **Add
motion**, for a part that moves with nothing yet. The builder's window only, and not while a draft of
Kinora's is open. A card opens on the stage's right (`make-move-card.tsx`; on a phone at the
foot, in the timeline's place until you close it), and it starts as a slide of that part, 100 mm up,
named after the part. Each choice has its name above it, top to bottom in the order you decide them:

- **Parts:** while the card is open, a click on a part, in 3D or in the parts tree, adds it to the
  move, and a click on it again takes it out. So do the crosses in the card's list. A part that
  already moves with another group, that holds parts of one that moves on its own, or whose
  assembly is in the move already can't join, and a note says why (`cantJoin` in `make-move.ts`).
- **Motion type:** Slide, Turn or Belt. A slide and a turn start again from their own first travel
  (100 mm, 90°), as mm and degrees don't mix. A belt runs across the floor, so a belt that would go
  up runs along the longer side of its parts instead.
- **Direction:** − or + along X, Y or Z in the drawing, or **Pick face**: the move goes square to the face
  you click, the same pick as for the front or the cut. A slanted face gives a slanted direction, shown as
  **Face**, with **Flip** in place of − and +. For a turn this is the axis it turns about, and the face's middle
  is the point it turns about (**Pivot**). Without a face it turns about the middle of its parts.
- **Max stroke** or **Max angle**, and **Drawn at**: the furthest it can go, and where it stands in the
  drawing (`modelledAt`). How far it goes in one step is that step's own **Stroke**. The bar under them drags
  Drawn at from one end to the other. A belt has a **Speed** instead, in mm/s, left out when 0.

Meanwhile the stage shows the new move as it would be: its parts in lime and the arrow of its whole
travel, as a chosen step's. A belt's arrow runs the length of its parts. **Add** (or Enter)
adds it to the motion as one change (`adding` in `make-move.ts`), so **Undo** takes it away. It is
made by hand, sure, with no steps yet: its row on the timeline is where you add them. Its id comes
from its name (`idFor`), and a belt's top is the top of its parts. Escape or **Cancel** drops it, and
so does going to another page. When someone else starts to build, or a
change of Kinora's waits for your answer, the card keeps the move and says why **Add** is off.

### Editing a motion

**Edit motion**, in the menu of a row on the timeline and of each of its parts, opens the same card for a
moving group or a belt that is there, with the values it has. It changes what the thing is: its name, parts,
direction, max stroke and where it is drawn. When it moves is in its steps, and the camera is in the tour. While
the card is open its tab says **Motion**. The rules are in `make-move.ts`:

- **The type stays** once a step or another motion uses it, or it carries something (`kindStays`): a step in mm means nothing to a turn.
- **Steps that went to the old end go to the new one.** Every other step keeps its number. The card says
  how many change, before you save. A step that is now too long for its motion ends at the new end too.
  A changed step you had approved needs a new approval (`editStep`).
- **Save** (or Enter) makes one change, so one **Undo** puts the motion and its steps back.

## Kinora's changes

While Kinora's draft waits, its step changes come as a newer draft, which you accept the same way
as the first one. Once the cycle is yours, each change Kinora makes goes into the chat:

- **Ask before Kinora changes the motion** (Settings › AI, on unless you turn it off): the change
  shows as a card, "Stopper 1: time 0.5 → 0.3 s", with Kinora's reason, **Accept** and **Reject**.
  A change to what a group carries, or to what a group or belt is mounted on (`change_group`),
  shows the same way, such as "Pusher: pushes from 20 mm" or "Gripper: now mounted on Lift".
  The card says everything that would change, small changes too: a number gets as many decimals as it
  takes to read as a new one, such as "wait 0.2 s → 0.15 s", and a profile of your own says its corners.
  While it waits, the timeline and the 3D view play the motion as it would be: each changed step
  see-through in the live colour where it would be (`bar-ghost`), its old place as a dashed outline
  (`bar-was`), and the cycle time as it would be. You can't edit the cycle meanwhile. Accept makes
  it; Reject drops it, and Kinora hears "The engineer rejected this change."
- **Off:** the change goes in at once.

Either way, a change in the motion is one line in the chat with **Undo**, and one step of the page's
Undo too, also when two of Kinora's changes land at the same time: each is built from its own
steps, in the order they went in. **Undo all**, at the chat's end, takes back every change Kinora made in that chat, and
only those. When a step changed since, Undo refuses in words, so your own edit is never lost. To take back
everything since a message, your own edits too, use **Rewind to here** under it.

**Kinora's cursor.** A lime pointer on carbon, named Kinora, acts each change out on the timeline:
it glides to the bar, then drags it to its new start or pulls its right edge, about half a second
a step, while the bar, the cycle time and the 3D view follow (`timeline/kinora-cursor.tsx`, run
by the dock). It plays the preview while a card waits, else the change itself. A click or Escape
skips it. It takes no clicks, moves by transform only, and is not drawn when the computer asks for
less motion. When Kinora chooses steps (`select_steps`) the timeline chooses the first; when it
plays a part of the cycle (`play`), the timeline plays it.

While you drag, the 3D view and the timeline show the change, and it is saved when you let go. The
dock tells the stage the motion it tries (`onTrying`), and the stage plays that until the drag ends.
The 3D view measures its groups again only when the moving parts change, so a new cycle each frame costs
only working out its places. With
50 bars over the real conveyor (Apple M4, 1440 × 900, 2026-12-12), dragging a bar while the cycle
plays stayed at 60 fps with no long task.

## Playing the cycle

`posesAt(cycle, t)` in `packages/viewer/src/poses.ts` gives where every group is at `t` seconds,
as one matrix per group in the drawing's frame, in metres. The places come from `placesOf` (see
"What the machine carries"):

- Every group starts where the drawing shows it. A move takes it from where it was to `to`, with
  its profile.
- A slide moves along its axis by how far it is from where it was drawn (`modelledAt`). A turn
  turns about its axis. A group or belt mounted on another group moves with it.
- A carried thing moves with whoever holds it then. On a belt it rides to the run's `to` station,
  or else to the next station ahead beside its path, with the smooth profile.
- A thing on its way out of the machine, or back in, keeps its size and its place. It turns
  see-through until it is gone, or the other way round. `posesAt` gives each group its matrix and
  how much of it shows (`shown`, from 0 to 1, eased so it starts and ends gently).

`createMoving()` in `packages/viewer/src/moving.ts` puts each piece of a group where its matrix says,
from where it was first drawn, so small errors never add up. Hidden pieces are skipped.

`createFading()` in `packages/viewer/src/fading.ts` draws a thing that fades. Its own pieces hide,
as hidden parts do, so a click goes through it. A copy of it is drawn in its own materials, made
see-through. Only its front shows, like glass: you never see its inside or its back faces. Its
shadow fades with it. Other copies of the same shape, such as the other pallets, stay solid. At
`shown` 1 the thing is drawn as before, by the model itself. At 0 nothing of it is drawn. The copy
is built once when the fade starts, and its materials once per thing, so a frame only moves it and
sets one number. The clock
runs in the view's own draw loop, so playing costs no React work. The time reaches the page through
`watchPlayhead`: the playhead line, the time and the fill of each running step follow it outside React
each frame, and React draws the timeline again only when a step starts or ends.

On the real conveyor (Apple M4, 1440 × 900, 2026-12-12), playing stayed at 60 fps with no long task,
hands off and while turning the model: the same as turning while still. The same with the timeline
open, measured again on the development server.

On a big cell it needs more care. The palletizing cell (10,264 parts, 6.9 M triangles, in the Factory at Ultra;
Apple M4, 1440 × 900 at Retina size, 2026-12-23) played at 28 pictures a second with the timeline open, and at 49
folded. Without the timeline at all it was 28 too: the time went into the pixels of the 3D view. Now a picture that
moves is drawn at 1× at most, and at less when the computer needs it (see "Sharp when still" in
[viewer.md](viewer.md#quality)): it plays at 59 with the timeline open, and a panel that folds went from 33 to 56 to 60.

The fade costs no more time a frame than the old shrink did (2026-12-13, test conveyor, same Mac and
window, the chip on, 12 s of a 4 s cycle in which two pallets leave and come back). The page's own
work in each frame, timed around every frame callback, was 1.7 to 2.0 ms in the middle with the
shrink and 1.9 ms with the fade, three runs each. Both stayed at 60 fps. Each thing that fades adds
8 draws while it fades (51 draws, then 59 with one, 67 with two), because its copy draws its depth,
its colour and its shadow.

Blue chevrons flow along each belt the way it carries, an arrow stands on each long slide or turn
while it moves, and labels can name the belts, groups and stations. A row's menu sets one belt's
chevrons to Stops (between its runs) or Never, and one group's arrow to Always or Never. See "Motion arrows and labels" in
[viewer.md](viewer.md#motion-arrows-and-labels).


Not yet: see-through glass doesn't follow moving parts.

## The showcase tour

The tour shows the machine at work, as a short film to show a customer or a team: the camera goes
from shot to shot while the cycle plays, and skips what no shot shows. **Play tour** in the stage's bar,
or S, plays it on the whole stage of the Motion page. On Model and Look the same button takes you to
Motion and plays it there (`&tour=play` in the address, which then forgets it). Its shots stand on the
timeline, in the camera's row (below).

**Several tours.** A cycle can have up to 20 tours, such as a long film for a customer and a short clip. They
are a list in `look.json` (`tours`), and the first one of a cycle is its main tour: it is open when you come to the Motion page,
and it plays wherever nobody picked one. Each tour has its own shots and its own look for the words. The name in the
camera's row opens the menu of the tours, with how long each film is:

- **Open another one.** The camera's row, Camera view, Play and Kinora all work on the open tour. It
  stays open while you are on Model or Look, and nothing is saved: the next time you open the module it is the main
  one again. An undo or a redo that changes another tour opens that one, so you see what came back.
- **New tour** adds a copy of the open one, one made from the motion, or an empty one. It opens at once, with
  its name ready to type over. **Ask Kinora** writes `/tour` for you.
- **Rename**, **Set as main** and **Delete…** are for the open one. Delete asks first, and says which tour becomes the
  main one. The only tour can't be deleted. Each of these is one undo step.
- **Someone who only watches** can open and play every tour, and try how its words look for themselves.

A tour with no `shots` is made from the motion. One with an empty list has none yet: it has no film to play or
share, and **+** adds its first shot. The names and the list are in `lib/tours.ts`, and the open tour in
`tour/use-showcase.ts`. Two tours may have shots of the same id, as a copy does. So the chosen shot, a shot that
plays alone and all else that belongs to one tour goes as another one opens (`use-camera-line.ts`).

**Shots.** A tour is a list of up to 100 shots (`Tour` in `@kinemate/schema`). Each has a title (48
characters at most), maybe a few words, the parts it frames (the whole machine without them), the
side it looks from (one of nine, from back left to front right, or the top), how the camera moves
(`push` in, `orbit`, `crane` up, `slide` or `pull` back), how long it lasts once the camera got
there, and maybe the step it shows. A shot may also set its own camera (`camera`), as a
film crew places one: where it stands and what it looks at as the shot starts and as it ends, in mm
in the drawing's axes. It goes from one to the other in a straight line with soft ends, and the
side, move and parts step aside until it is taken off.

**Following the product.** A product is somewhere else at each time of the cycle, so a shot is tied
to the cycle by its step and its place on the line (below). A shot's camera may also follow a carried
thing or a moving group, or a part or sub-assembly inside one (`camera.follow`: an id or a path). Its
poses are then where the camera stands with the cycle at the step's start (0 s for a shot with no
step), and the whole camera moves with the middle of what it follows as the cycle plays on, so a
pallet filmed on the belt stays in the picture, and so does a gripper at the end of a turning arm,
which swings far from the arm's middle (`cameraFrame` in `apps/web/src/components/tour/tour-path.ts` and
`followOf` in `apps/web/src/lib/tour-follow.ts`). A part goes with the group it is in: the 3D view measures
it once as it is drawn (`measure`), hidden or not, and the group's move takes it from there. For a part
that a new STEP file no longer has, the camera follows the group's middle.

As the poses are kept for one moment, they are taken along when that moment changes (`takenAlong`): when the
shot starts with another step, follows another thing or does another move. The picture it starts with stays
the same.

A change of the motion, yours or Kinora's, takes them along too, in every tour of that cycle (`goAlong` in `use-showcase.ts`), such as
when you delete the step a shot starts with, or an earlier move of what it follows ends somewhere else. So the camera still
films the thing. It is no step of Undo of its own: an undo, a redo and a refused save change the motion too, and take
the cameras along the same way (`changeAlong` in `use-choice.ts`). The page remembers how each camera was set, and
where it stood with each motion since (`Way`). So every way back ends exactly where it was.

While a draft of Kinora's shows, and when you accept it or undo that, the cameras stay as they are. You may have set a
camera on the draft or on the saved motion, and the tour doesn't say which.

**Walking.** A shot's camera may also walk over the floor, as a person who shows someone round
(`camera.points`, 2 to 12, and `camera.eye`, `ShotWalk` in `@kinemate/schema`):

- **The way.** One smooth line goes through all the points, at an even pace with a soft start and stop
  (`walkWay` and `walked` in `packages/viewer/src/walk.ts`). The points are kept in mm in the drawing's axes, and are put
  on the floor each time the way is worked out (`onFloor`), so a machine you stand higher later is still
  walked past on its floor. The camera is `eye` mm over it: 1600 at first, 300 to 5000.
- **The look.** Each point looks at a group, a part or a sub-assembly, wherever it stands by then
  (`looks`), or **Straight ahead**. Between two points the camera turns from the one look to the other, as a
  head turns (`walkCamera`). Straight ahead is where the way goes over the next 1.2 m, so the camera turns
  before a bend, and turns round step by step where the way goes back on itself.
- **The first walk.** **Walk** starts with two points, from under where the shot's camera stands straight on to
  what it looks at. It ends 1.5 m before that, or before the first thing in its way, and goes no faster than
  0.7 m a second (`firstWalk` in `walk-edits.ts`). It looks at what the shot's step moves, or else at what the
  shot shows.
- **What it goes through.** The 3D view looks for what a person as tall as the eye height and 10 cm would walk
  into, 45 cm wide, with the machine as it stands when the walk is there (`walksInto`, `bumpsOf`). A cable duct
  you step over doesn't count. A red dot on the way and a line in the Shot panel say "Goes through Gate", and
  **Make transparent** there has the shot look through it. With **Transparency** on Auto the shot looks through all of it
  by itself, but never through what it looks at.

**The way into a shot.** Each shot says how the tour goes into it from the shot before, or from
where the camera stands as the tour starts (`transition`). Left out, the camera glides there in
1.5 s (`TOUR_GLIDE`): what it looks at slides across while the camera swings round it, with soft
ends. A `cut` is there at once, as films cut. A `fade` takes 1 s (`TOUR_FADE`): the picture goes
dark on the shot before, the camera jumps while it is dark, and it comes back on the new shot, whose
words show from the dark on. The dark is a layer over the picture, under the bars, the words and the
controls (`momentOf` in `tour-path.ts`, `dark` on each frame). With less motion a glide cuts too, and
a fade still fades, as it moves nothing. A shot that follows something is aimed at where it is at
that moment, so the way in lands on a moving thing without a jump.

**Transparency.** A shot may draw parts see-through while it shows, so a gripper inside a guard or a
pallet behind a frame stays in sight (`seeThrough`). Left out, nothing turns see-through, which suits
most shots. `auto` finds the parts in the way once, as the tour starts: rays from where the camera
stands as it arrives, halfway and at its end to what the shot looks at (what it follows or a walk
looks at, else its parts or its step's parts), with the cycle where it will be then, and turns the parts they meet to
glass while the shot shows (`inTheWayOf` on the 3D view, `glassOf` in
`apps/web/src/components/tour/tour-set.ts`). A list of paths turns those parts to glass instead.
**Transparency** in the Shot panel picks Off, Auto or the part selected on the stage;
while some are chosen, **+** adds the selected part to them. The glass fades in as the shot starts
and out as it ends, or once the camera has glided away from it (`glassAt`), and is gone when the tour stops. It stays where the parts were found: a moving
part's glass doesn't move with it (see below).

**Hidden parts.** A tour can leave parts out of its film, such as a fence that stands in every picture. It keeps two
kinds of lists, by path (`HiddenParts` in `@kinemate/schema`), and a sub-assembly stands for all in it:

- **The whole tour.** `hides` of the tour: these parts are in no shot.
- **One shot.** `hides` of a shot are the parts it hides beside those, and `shows` the ones of the tour it shows again.
  Only what differs from the whole tour is kept.

Where one path lies inside another, the nearest to a part decides, so a shot can hide a frame and show one door of it.
`filmHides` (`packages/schema/src/film-hiding.ts`) makes the one sum of these lists, and every film asks it: Camera view,
Play tour, the small pictures, the preview in the Share window and the video. A part hides or shows at once, from when the
camera sets off for a shot on, or in the middle of a fade. The cameras are placed, and what is in the way is found,
without the hidden parts. The motion never changes: a hidden part still moves, and still counts where a thing stops.

In **Camera view** the parts tree is about the film, not about what you hid for yourself (`tour/use-film-hiding.ts`):

- **To hide a part**, press H, or use its eye in the tree, **Hide** on its card, or its menu, which names both places. The
  small button in the title of the parts, "Whole tour" or "This shot", says where. This shot is the one at the playhead,
  so the button is back on Whole tour where none is, and when you leave Camera view.
- **A note** over the film says what you did and where, and has a button that does it in the other place instead.
- **Shift+H** shows all again in the place you chose. I (**Show only**) is off, as it is only a look for yourself.
- **After you turned the view by hand** the film's parts stay hidden, until you click **Free view**.

**Free view** shows what you hid for yourself, and that never changes a film. From there, **Hide in tour** in a part's
menu hides it in the whole tour or in the shot at the playhead. **Hidden** in the menu of the tours lists what the whole
tour hides. Its **Copy from Free view** takes over what you hid in Free view, in place of that list, and **Show all**
empties it, also in every shot.

The **fasteners** hide all together, by the switch at the foot of the parts tree, and in a shared file by the one in the
Share window. No tour keeps them. A part that a new STEP file no longer has stays on the list, but no screen counts it.
Each change is one step of Undo. Someone who only watches sees the lists and can't change them. The sums are in
`lib/film-hiding.ts`.

**The line.** The shots stand on one line of time that runs on through the cycles: second `t` of the
cycle's loop `n` is at `(n - 1) × cycle + t`. Each shot says where it stands (`TourShot`):

- `at`: when the camera is there, in seconds from the start of its step, or from the start of the cycle
  for a shot with no step. Half a second before the step (`-0.5`, `TOUR_SETTLE`) is the usual place. A
  shot of a step moves with that step when the cycle changes.
- `cycle`: which loop it stands in, from 1. Left out, the first.
- `seconds`: how long it stays there. A shot you keep may last 1 to 600 s, and run on over the end of the
  cycle.

A shot is a block on the line, from when the camera is there to when it sets off (`blocksOf`). The way
in lies before the block. Two blocks never overlap: a later shot, with its way in, cuts the one before it
short. A shot with nothing left is covered, and the film leaves it out.

**The film.** `filmOf` turns the line into what plays, and the live tour, Camera view, the video and
its length all use it (`packages/schema/src/tour.ts`):

- Shots that follow one another play as one run, and the cycle never stops in it. A gap of up to 1 s
  beyond the way in (`TOUR_BRIDGE`) is bridged: the shot before stays on.
- A longer gap is skipped, and the cycle jumps over it. A skip is a cut, or a fade when the next shot
  fades in. It is never a glide, as the machine jumps. In a fade the shot before plays on until the
  picture is dark, and the next one plays from there.
- The live tour first goes from where the camera stands to its first shot. The machine waits at the start
  of the cycle while it does. A video opens on the first shot at once.
- At the end the tour fades and starts again (`againOf`). When its end meets the first shot's place in the
  next loop, nothing jumps: the camera goes there as that shot says.

**Shots with no place.** A tour from before shots had places, and one Kinora suggests, has no `at`.
`onLine` gives each shot its place, and nothing is written to `look.json` until you change the tour:

- A shot of a step gets there half a second before its step starts, in the first loop that leaves the
  camera time to come. It joins a long move late while a second of it is still to come (`TOUR_SEEN`).
- A shot with no step follows the one before it at once. So does every shot of a machine with no cycle,
  and a shot whose step is gone from the cycle, also when it has a place. It is of no step from then on,
  so your next change to the tour leaves it there. When only a draft of Kinora's lacks the step, a change to
  another shot keeps the step and the place in `look.json`, so the shot is back in its place if you don't take the
  draft (`withSteps` in `lib/tour-edits.ts`).
- Shots with no step at the start end as the camera sets off for the first step. With too little time
  before that step, the first of them gets shorter, but never under 3 s. Else they open the first loop,
  and the step's shot comes when it can.

**The tour made from the motion.** Until the builder changes a shot of it, such a tour is made from the cycle
(`autoTour` in `apps/web/src/components/tour/auto-tour.ts`): the whole machine orbited, then the belts
and moving groups one after the other, then one full cycle pulled back from. Each mover is shown in a
move out from where it stands, such as a lift going up, never in one that brings it home. Movers that
always move at the same times, such as the four rods of a clamp, share one shot. A belt is followed
with a slide, a lift craned, a slide pushed in on and a turn orbited. Each shot lasts as long as its
step and a little, at most 8 s. The shots between the first and the last take 40 s at most, so the tour is
about a minute, short enough to post, and a video of it is the same tour. A machine with many movers gets shorter
shots, at most 6 s or 5 s, and those that still don't fit are left out.

The tour stands on the line from the start of the cycle, and never just waits for the next step
(`planOf`):

- Next comes the first step the camera can reach of a mover not seen yet, in this loop or a later one.
- Of the movers it can reach within 4.5 s of that, the one that moves least often goes first, as it gives
  the fewest chances. The tour is also planned with less patience, and the plan that shows the most wins,
  then the one with longer shots, then the one over fewer loops.
- The shot before holds a wait of up to 4.5 s. The film skips a longer one with a cut.

The 3D view then looks along the tour and settles it (`settle` in `tour-set.ts`):

- **A clear side.** Each shot of a step tries the front corners, the front, the ends, the back and the
  top, and takes the first side where hardly anything stands in front of what it shows (`clearShot` in
  `tour-path.ts`, `clearWay` on the 3D view). A belt is first tried square to its way, so the slide
  follows it. What still stands in the way there, such as a fence, turns to glass for that shot. The
  mover's own housing stays solid unless it hides it, and a thing that moves is never glass.
- **The load too.** A shot of a belt also frames what the belt carries, as a pallet is often far bigger
  than the belt under it.
- **Cuts.** The camera glides from shot to shot, but cuts where it would fly past a post so close that
  it sweeps across the picture, or through a guard (`withCuts` in `tour-path.ts`, `fliesPast` on the 3D
  view). The shot before then stays on for the time the glide took (`goInto`), so the cycle never jumps
  for the cut.

This happens once, as the Motion page opens or a video of the tour is made, in small steps, one shot or one
glide each, so the page keeps drawing (`useSettled`). The steps wait while you use the page or the cycle
plays (`whenQuiet` in `quiet.ts`). Camera view, which shows the shots big, has them go one right after the
other, and playing the tour or changing a shot finishes what is left at once. A tour the builder or Kinora
made is never settled: it keeps its own sides, glass and ways in.
A shot of parts films them close and low, as a camera beside the machine (see "The tour's camera"
in `docs/viewer.md`).

**The camera's row.** The first row of the timeline, pinned under the ruler, holds the open tour's shots
(`timeline/camera-row.tsx`). Each stands over the time it shows, as pictures of what its camera sees, with its
move and as much of its title as fits, which stay in sight while you move along the time. Between two shots a line is
a glide, a dark block a fade, and a bare seam a cut; zoomed in, a small button there picks another way. Thin dashes are
a part that no shot shows, which the film skips. A shot that a later one covers is a slim, faint bar. A tour that runs on
through the cycle more than once shows one loop at a time, picked with **Loop 1 | 2** beside the tour's name. The row is 44 px high.
Folded it is 32 px, room enough for that choice, and each shot keeps the icon of its move and its title.

- **Drag** a shot to move it, or either end to stretch it. It snaps to its step, to the shots beside it and
  to the playhead, and lasts at least a second.
- **+** at the playhead adds a shot from the view you see now: pick its move. It runs to where the camera
  sets off for the next shot, 10 s at most. A double click on an empty part of the row does the same there.
- **From a part or a row.** A right-click on a part in the 3D view or in the parts tree, or its "...", has
  **Follow in a new shot** when the cycle moves it, and **Show in a new shot**, which holds still on it. The menu
  of a group's row on the timeline has **Follow in a new shot** too, also for a copy. The shot looks from the side
  you look from now, and what is in its way turns see-through (`filmThing` in `use-camera-line.ts`). The shot keeps
  the thing's `parts`, so they stay solid, and **Reset framing** frames them.
- A right-click on a shot plays from it, splits it at the playhead (⌘B), makes a second one of it, sets its
  way in and what it looks through, and deletes it (Delete). Shift and an arrow key move the chosen one.
- The tour's name opens the menu of the tours (above). It also plays the tour, sets how its words look and adds a
  cycle.

A tour made from the motion says so on the timeline's bar. The first change makes it yours: it is then never made
again by itself. One that changes nothing, such as a shot dropped where it was, leaves
it automatic. For a fresh one, add a new tour from the motion. Every change is one change of `look.json` (`tours`), so
the stage's Undo takes it back. Quick
changes to one thing, such as a slider you pull, are one step of Undo together. A shot or a point of a walk
that you add or take away is always a step of its own (`alone` in `use-choice.ts`). A
shot needs no approving, unlike a step: it only says what the film shows, never how the machine moves. Only the
builder changes the shots; everyone sees and plays them. The sums are in `lib/tour-edits.ts` and
`timeline/camera-layout.ts`, and the line itself in `tour/use-camera-line.ts`. A phone has no camera's row, so it plays the main tour.

**The pictures.** The 3D view draws each shot's picture once, one at a time, and keeps it, so Undo draws
nothing again (`use-shot-pictures.ts`). They are framed for the film's 16:9, not for the window you have, show
what the film shows, and are drawn again when the machine's look, or what the film hides, changes. A section cut never
shows in one. The chosen shot's go first. Each waits only for its own shot to be
looked along, so they come one after the other from the left. They come while the cycle plays too, with four
times as long between two of them as one took, so it hardly stutters. The machine is never looked along
then, so a shot that was not yet looked along shows as it was made until the machine rests.

**Camera view and Free view.** A choice on the timeline's bar says what the stage shows. A click on a shot goes
to Camera view.

- **Camera view** shows the film at the playhead: the largest 16:9 picture that fits between the cards, with
  the shot's words as the tour shows them, and the scene going on round it, dimmed (`tour/film-frame.tsx`). Play
  plays the film there, skips included. A floating Parts card steps aside, and a cut, the tools or the view cube don't show. Where
  no shot is, it says so and offers **Add shot**. Take the view by hand and you are in Free view, from where the
  camera stood; the shot stays as it was, and so do the film's hidden parts. A note then offers **Set start**, **Set
  end** and **Back to camera**.
- **Free view** is the stage as ever. While a shot is chosen, its camera stands on the machine: where it starts,
  where it ends, the way between and where it looks now (`tour/camera-on-machine.tsx`). A small live picture at the
  top of the free part of the stage shows what it sees, and a click on it goes back to Camera view. The view steps back
  first when a camera would stand out of sight or under a card (`fitCameras` in `stage.ts`).
- **A walk in Free view** is drawn on the floor (`tour/walk-on-machine.tsx`): its way, its points by their
  numbers, and a post under the camera that says how high it is. Drag a point to move it, or the small
  round between two points to add one there. The arrow keys move the point you are at by 10 cm as you look at the
  floor, or by 50 cm with Shift, and Delete takes it away. Past the first thing it goes through, the way is dashed.
  A walk you just made opens here, with its whole way in sight.

Neither redraws the page as the film plays: what follows it asks the line itself (`useSeen`).

**The Shot panel.** The panel a chosen step opens in, called Shot while a shot is chosen (`tour/shot-card.tsx`): the title, which you
type over, its **Description**, the few words the film shows under the title, what the camera does (**Hold**, **Push
in**, **Pull back**, **Orbit**, **Slide**, **Crane up**,
**Follow** or **Walk**), its first and last pictures, the step it **starts with**, and its **transition** (**Glide**, **Cut** or
**Fade**). **Set** under a picture keeps where the 3D view's camera stands now as that end of the shot's own
camera; the other end stays where it was. For a camera that follows something, the pose is set back to where
that thing stood as the step starts. **Follow** rides along with what the shot's step moves, or the part chosen on
the stage when a group moves it; a list then picks another. The shot starts from where it did, and goes with the
thing from there. **Walk** shows the points of the walk in place of the two pictures, each with what the camera
looks at there, **+** for one more a few steps on, and the eye height. **Hidden** lists what this shot hides: the parts
only it hides, then those of the whole tour. The eye of a row shows its part again in this shot. Under **More** are its
length, what it looks through, the side it looks from, and **Reset framing**, which takes its own camera off again.
**Play shot** plays it alone.

**Looks.** Three ways to show the words, picked in the menu of the tours or while the tour plays, and saved
with the tour (`look`):

- **Cinema** (the default): black bars above and below, and the title large at the bottom left.
- **Caption**: the shots as chapters along the top, and a band along the bottom with the shot's
  number, title and words, and what the cycle does now.
- **Callout**: a small card beside the parts the shot shows, with a line and a ring that point at
  them, drawn each frame.

**While it plays.** Every card and bar steps aside and nothing marks the machine. The controls show
while you move the pointer: the shot before, pause, the next shot, the look, full screen and Esc.
Escape or S ends the tour, Space pauses it, and the arrow keys go to the shot before or after. It
takes those keys first, also when it was started from the chat. For someone who asked for less
motion the camera cuts from shot to shot and holds still in each.

**Kinora.** `/tour` asks Kinora for a tour. It reads `tour_guide` first: how to film any machine,
as a film crew would, with this machine's numbers and where each product stands as each step starts.
Then it answers with `suggest_tour`, placing each camera close to what it shows, and its card in the
chat plays the tour from any shot; **Use tour** adds it to your tours as "Kinora's tour" and opens it, and Undo takes it
away again (see "Suggested tour" in `docs/ai-runs.md`).

**Kinora and the camera's row.** Kinora also reads the shots you have and changes them: "make shot 6 closer",
"walk in from the front", "the end is too slow". It works on the tour that is open as you send the message,
whichever you open after that. **Chat with Kinora** in the Shot panel puts that shot in your message. Unlike your own
edits, its changes wait for you, with **Ask before Kinora changes the motion** on. The
card says what changes, such as "Shot 6: closer, 3.1 to 1.9 m away" or "3 shots: shorter, 15 to 9 s" with a row
for each (`shotsAsk` in `tour/shot-words.ts`). Until you accept or reject it, there are two versions of that tour
(`version` in `use-camera-line.ts`):

- **Current / Kinora's**, on the film in Camera view, picks the one you see: the film, the row, the pictures and
  the Shot panel all follow it. The playhead stays as far into the shot. Free view shows Kinora's.
- **On the row** a changed shot is washed out, with an edge in the live colour and its number (`shot-ghost`). Its old place
  is a dashed outline (`bar-was`).
- **A change of what the whole tour hides** ("hide the fence in the video") opens Camera view, where Current / Kinora's
  shows the film with the parts and without them.
- **What opens by itself, once:** the tour it is for, if you have another one open. Then one changed shot opens in
  Camera view, a new walk in Free view with its way on
  the floor, and for a removed one the film shows what comes in its place. Several changed shots only turn the
  row to the cycle they are in. The panels stay as they are, so the chat you are in is never covered: click the shot to
  see its panel.
- **No shot of that tour can be changed meanwhile**, on the row or in the Shot panel, and it can't be deleted. Undo
  waits at the last step of any tour (`held` in `use-history.ts`). A bar you were dragging still goes where you let go
  of it (`keep` in `use-camera-line.ts`). If it was the same shot, Accept writes nothing, and Kinora reads the
  line again.

Accept makes them yours, and each change has **Undo** in the chat (see "Changing the tour's shots" in
`docs/ai-runs.md`).
