/**
 * The motion's own words: what a step does, and why a change to the motion can't be. The names are the
 * machine's own: parts, steps and stations. A person reads the problems, and {{agent}} in English.
 */
export const motion = {
  // What a step of the cycle does, after the name of what moves, such as "Pop-up to 100 mm".
  step: {
    slide: "{{name}} to {{to}} mm",
    turn: "{{name}} to {{to}}°",
    runs: "{{name}} runs",
    runsTo: "{{name}} runs to {{station}}",
    // A carried thing, such as a pallet, changes hands: it leaves the machine, or something else holds it now.
    leaves: "{{name}} leaves",
    setDown: "{{name}} is set down",
    setDownAt: "{{name}} is set down at {{station}}",
    passes: "{{name}} passes to {{to}}",
    passesAt: "{{name}} passes to {{to}} at {{station}}",
    onto: "{{name}} goes onto {{to}}",
    ontoAt: "{{name}} goes onto {{to}} at {{station}}",
  },
  // Who holds a carried thing when no belt or moving group does. "Away" is out of the machine.
  holder: {
    ground: "the ground",
    away: "away",
  },
  // A cycle nobody named yet, by its place among the cycles of the module.
  cycleNumber: "Cycle {{number}}",
  problems: {
    // What is wrong in one of several cycles: `cycle` is its name, and `problem` one of the sentences below.
    inCycle: "{{cycle}}: {{problem}}",
    nameTwice: 'The name "{{name}}" is used twice.',
    nameKept: 'The name "{{name}}" is reserved for a place of carried items. Choose another name.',
    // "Held" and "rides on": a carried thing, such as a pallet, lies on a belt or another moving part.
    holdsItself: `"{{thing}}" can't be held by itself.`,
    ridesOnNothing: '"{{thing}}" rides on "{{on}}", which is not a belt, slide, turn or carried item.',
    // Travel: how far a slide or a turn can go, in mm or degrees.
    drawnPastTravel: '"{{group}}" is drawn at {{at}}, past its travel of {{travel}}.',
    startsPastTravel: '"{{group}}" starts at {{at}}, past its travel of {{travel}}.',
    carriesPastTravel: '"{{group}}" carries from {{at}}, past its travel of {{travel}}.',
    mountedOnNothing: '"{{group}}" is mounted on "{{on}}", which is not a slide or turn.',
    turnsWithNoBelt: '"{{group}}" turns with "{{belt}}", which is not a belt.',
    beltHasNoSpeed: '"{{group}}" turns with "{{belt}}", which has no speed. Give the belt a speed in mm/s.',
    copyAtNoStation: 'The copy "{{copy}}" of "{{of}}" stands at "{{station}}", which is not a station.',
    mountLoop: "Groups are mounted on each other in a loop: {{loop}}.",
    holdLoop: "Carried items hold each other in a loop: {{loop}}.",
    runsNoBelt: 'Step "{{step}}" runs "{{belt}}", which is not a belt.',
    runsToNoStation: 'Step "{{step}}" runs to "{{station}}", which is not a station.',
    movesNothing: 'Step "{{step}}" moves "{{group}}", which is not a slide or turn.',
    movesDriven: 'Step "{{step}}" moves "{{group}}", which turns with its belt and has no steps of its own.',
    movesPastTravel: 'Step "{{step}}" moves "{{group}}" to {{to}}, past its travel of {{travel}}.',
    passesNothing: 'Step "{{step}}" passes "{{thing}}", which is not a carried item.',
    passesToItself: 'Step "{{step}}" passes "{{thing}}" to itself.',
    passesToNothing: 'Step "{{step}}" passes "{{thing}}" to "{{to}}", which is not a belt, slide, turn or carried item, nor "{{ground}}" or "{{away}}".',
    putsAtNoStation: 'Step "{{step}}" puts "{{thing}}" at "{{station}}", which is not a station.',
    waitsForNothing: 'Step "{{step}}" waits for "{{before}}", which is not a step.',
    waitLoop: "Steps wait for each other in a loop: {{loop}}.",
    movesAtOnce: 'Steps "{{one}}" and "{{other}}" both move "{{group}}" at the same time. Start one after the other ends.',
    // A pin joins two parts so they turn about one point, such as a cylinder's rod and the lever it pushes.
    pinnedToItself: '"{{group}}" is pinned to itself.',
    pinnedToNothing: '"{{group}}" is pinned to "{{to}}", which is not a slide or turn.',
    pinNeedsThree: `"{{group}}" is pinned to "{{to}}" through {{joints}} slides and turns ({{names}}). A pin joins a loop of three, such as a cylinder's rod, its body and the lever it pushes.`,
    pinNeedsTurn: 'The loop pinned at "{{group}}" has no turn. It needs one, such as a lever.',
    pinNotFlat: `The loop pinned at "{{group}}" doesn't move in one plane: its turns need one axis, and its slides must move across it.`,
    pinTwoDrivers: 'In the loop pinned at "{{group}}", only one group may have steps or a start of its own, but {{names}} do. The pin moves the others.',
    pinTwoLoops: '"{{group}}" is in two pinned loops. A slide or turn can be in one only.',
  },
} as const;
