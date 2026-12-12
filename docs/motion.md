# Motion

A module's motion lives in one file, `motion.json` (the `MotionFile` shape in
`packages/schema/src/motion.ts`). The timeline, the player, the cycle time and Kinora all read it.
Only the module's builder writes it (`saveMotion` in `@kinemate/workspace`).

## Where it comes from

Find what moves hands in a proposal: belts, moving groups, stations, and a first draft of the
cycle. `motionFromProposal` turns it into the first `motion.json`. Every step starts as Kinora's
(`by: "kinora"`), with its reason and its time marked as a guess, and moves with the `smooth`
profile.

## Steps

A step either moves a group to `to` (mm for a slide, degrees for a turn, from its start), or runs
a belt for its time. A run may name a station in `to`: the belt carries its pallets there.

When a step starts:

- `{ "first": true }`: at the start of the cycle.
- `{ "after": "s1", "wait": 0.2 }`: when step `s1` ends, plus the wait.
- `{ "with": "s1" }`: when step `s1` starts, plus the wait.

Steps never wait for each other in a loop. `motionProblems` says, in plain words, what doesn't fit
together, with the same checks as a proposal (`proposalProblems`), and parsing refuses such a file.

## The sums

`timing(steps)` gives each step's start and end, the cycle time (the latest end), and the
**longest chain**: the steps whose times add up to the cycle time, first to last. Speeding up any
other step doesn't shorten the cycle. A "with" step starts with another, so that other step's own
time is not on the chain. 300 steps in a row take well under a frame (a unit test checks it under
16 ms).

## How a move goes

A move's **profile** says how it speeds up and slows down: `air` (leaves fast, cushioned at the
end: 10% of the time speeding up, 30% slowing down), `smooth` (40% and 40%), `even` (one speed), or
your own shares. In between it keeps its top speed. `along(u, profile)` gives how far along the move
is at `u` of its time, from 0 to 1; `moveSpeeds(distance, time, profile)` gives its top speed and how
fast it speeds up, for sizing a motor.
