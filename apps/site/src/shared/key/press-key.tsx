import type { CSSProperties, ReactNode } from "react";
import { LookPicture, smallAndLarge } from "../look/picture.tsx";
import "./press-key.css";

type Box = { left: string; top: string; width: string; height: string };
/** One key of a drawn picture, measured from it. */
export type KeyPlace = {
  cap: Box;
  /** What shows of the cap: the rim of its hole hides its foot. */
  hole: string;
  /** How far it goes down, in hundredths of the picture's width. */
  down: number[];
  /** What is round it, with its shadow. */
  near: Box;
};
/** The picture the keys are in: its name, how wide its two files are, and how wide a part of it is shown. */
export type Board = { name: string; widths: readonly [number, number]; sizes: (share: number) => string };

function Piece({ board: { name, widths, sizes }, of, box }: { board: Board; of: string; box: Box }) {
  const share = parseFloat(box.width) / 100;
  return <LookPicture name={`${name}-${of}`} kind="webp" widths={smallAndLarge(widths[0] * share, widths[1] * share)} sizes={sizes(share)} />;
}
export const BoardPicture = ({ board: { name, widths, sizes } }: { board: Board }) => (
  <LookPicture name={name} widths={{ [widths[0]]: widths[0], [widths[1]]: widths[1] }} sizes={sizes(1)} />
);
/** What is round a key, as it looks while the key is down. */
export const KeyRound = ({ board, of, place }: { board: Board; of: string; place: KeyPlace }) => (
  <span className="press-round" style={place.near}>
    <Piece board={board} of={`${of}-round`} box={place.near} />
  </span>
);
/** A cap in its hole. `children` is what lies on it and moves with it. */
export const KeyCap = ({ board, of, place, children }: { board: Board; of: string; place: KeyPlace; children?: ReactNode }) => (
  <span className="press-hole" style={{ ...place.cap, clipPath: place.hole } as CSSProperties}>
    <span className="press-cap" data-down={place.down.join()}>
      <Piece board={board} of={of} box={place.cap} />
      <span className="press-low">
        <Piece board={board} of={`${of}-low`} box={place.cap} />
      </span>
      {children}
    </span>
  </span>
);
