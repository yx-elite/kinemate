/** How many there are of something. Each stands alone or beside other facts, never inside a sentence. */
export const counts = {
  // A part of a machine, such as a bolt or a plate.
  parts_one: "{{count}} part",
  parts_other: "{{count}} parts",
  // A module is one machine of a line.
  modules_one: "{{count}} module",
  modules_other: "{{count}} modules",
  // A step of a machine's motion, such as "the lift goes up".
  steps_one: "{{count}} step",
  steps_other: "{{count}} steps",
  // A cycle of a machine, such as its normal one and one for bad parts.
  cycles_one: "{{count}} cycle",
  cycles_other: "{{count}} cycles",
  // A shot of the camera in the showcase tour.
  shots_one: "{{count}} shot",
  shots_other: "{{count}} shots",
  // Something that moves by itself on a machine, such as a lift or a belt. `groups` is the same, where there is little room.
  groups_one: "{{count}} group",
  groups_other: "{{count}} groups",
  // One time Kinora works for you.
  runs_one: "{{count}} run",
  runs_other: "{{count}} runs",
  // What an AI reads and writes is counted in tokens. `tokens` is the count in short, such as "12.4k".
  tokens_one: "{{tokens}} token",
  tokens_other: "{{tokens}} tokens",
} as const;
