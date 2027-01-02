import festoAir from "./festo-air.json" with { type: "json" };
import iso from "./iso.json" with { type: "json" };
import pba from "./pba.json" with { type: "json" };

// What the catalogue is made of. Another maker or another standard is one more file here, and no new code. The first that has what is asked is the usual one.

export const MAKERS: unknown[] = [pba, festoAir];
export const STANDARDS: unknown[] = [iso];
