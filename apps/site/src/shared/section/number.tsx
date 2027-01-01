import type { ReactNode } from "react";
import "./number.css";

/**
 * The big number behind a section. It moves a little slower than the section: it hangs behind it as it comes, and stays behind it as it goes.
 * It counts by itself, in the order of the page. `ways` says how far in window heights, for each of the two. It must never reach the foot of its section, which would cut it flat.
 * Where a machine fills the section with a ground of its own, `shape` is that machine: the number lies over the ground then, and leaves the shape out.
 */
export const BigNumber = ({ ways, shape }: { ways: [comes: number, goes: number]; shape?: ReactNode }) => (
  <div className={`number-lay${shape ? " number-over" : ""}`} aria-hidden>
    <i className="number" data-ways={ways.join()} />
    {shape}
  </div>
);
