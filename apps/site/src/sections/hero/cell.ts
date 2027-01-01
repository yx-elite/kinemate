// The cycle of the machine on the laptop, as its timeline shows it.
import type { Cycle } from "../../shared/timeline/timeline.tsx";
import cell from "./cell.json";

type Row = Cycle["rows"][number] & { /** What moves, as paths into its 3D model. */ part: string[] };
export const CELL = cell as unknown as Omit<Cycle, "rows"> & { rows: Row[] };
/** Where the playhead stands in the picture, in seconds. */
export const START = 3.8;
