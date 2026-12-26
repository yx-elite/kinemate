type Three = readonly [number, number, number];

const ALONG = Math.cos(Math.PI / 6);
/** Where a point of the machine is in the picture, seen from above at an angle. */
const seen = (x: number, y: number, z: number) => `${((x - y) * ALONG).toFixed(3)},${((x + y) / 2 - z).toFixed(3)}`;

/** A gantry over a conveyor, as boxes from the back to the front: where each stands, its size, and whether it is paler, as what the machine moves. */
const BOXES: { at: Three; size: Three; load?: true }[] = [
  { at: [4.9, -1.3, 0], size: [0.8, 0.8, 5.2] },
  { at: [0, 0, 0], size: [10.6, 2.4, 1.4] },
  { at: [0.8, 0.4, 1.4], size: [1.7, 1.6, 1.4], load: true },
  { at: [8, 0.4, 1.4], size: [1.7, 1.6, 1.4], load: true },
  { at: [4.9, 3, 0], size: [0.8, 0.8, 5.2] },
  { at: [4.8, -1.5, 5.2], size: [1, 5.5, 0.8] },
  { at: [4.9, 0.85, 3.5], size: [0.8, 0.8, 1.7] },
  { at: [4.45, 0.4, 3.1], size: [1.7, 1.7, 0.4], load: true },
];

/** The three sides of each box you can see. */
const PIECES = BOXES.map(({ at: [x, y, z], size: [w, d, h], load }) => {
  const [far, front, up] = [x + w, y + d, z + h];
  const kind = load ? "--toy-load" : "--toy";
  return [
    { fill: `var(${kind}-top)`, points: [seen(x, y, up), seen(far, y, up), seen(far, front, up), seen(x, front, up)].join(" ") },
    { fill: `var(${kind}-left)`, points: [seen(x, front, z), seen(far, front, z), seen(far, front, up), seen(x, front, up)].join(" ") },
    { fill: `var(${kind}-right)`, points: [seen(far, y, z), seen(far, front, z), seen(far, front, up), seen(far, y, up)].join(" ") },
  ];
});

const SHADOW = [seen(0.8, 0.6, 0), seen(11.5, 0.6, 0), seen(11.5, 3.2, 0), seen(0.8, 3.2, 0)].join(" ");

/** A toy machine in the middle of a picture: flat greys with one line round each piece, quiet enough that the panels stand out (`tiny-page`). */
export function ToyMachine({ x, y, scale }: { x: number; y: number; scale: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${scale}) translate(-3.55 -1.2)`} strokeLinejoin="round">
      <polygon points={SHADOW} fill="var(--toy-shadow)" />
      {PIECES.map((sides, index) => (
        <g key={index}>
          {sides.map(({ points }) => <polygon key={points} points={points} stroke="var(--toy-line)" strokeWidth={0.38} />)}
          {sides.map(({ points, fill }) => <polygon key={points} points={points} fill={fill} stroke={fill} strokeWidth={0.08} />)}
        </g>
      ))}
    </g>
  );
}
