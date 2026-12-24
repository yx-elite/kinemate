/** The view cube at the foot of the 3D view: a small cube on a compass, which turns as the machine does. */
export const cube = {
  name: "View cube",
  // On the faces of the cube, in capitals: one short word each.
  face: { front: "Front", back: "Back", left: "Left", right: "Right", top: "Top", bottom: "Bottom" },
  // The buttons a screen reader reads out. Each looks at the machine from that side.
  view: { front: "Front view", back: "Back view", left: "Left view", right: "Right view", top: "Top view", bottom: "Bottom view" },
  // North, east, south and west on the compass: one letter or sign each. North is the back of the machine.
  compass: { north: "N", east: "E", south: "S", west: "W" },
} as const;
