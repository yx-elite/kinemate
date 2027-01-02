import { numberText, t } from "@kinemate/words";

/** How far something turns, as a person says it: in degrees, and from more than one full turn in turns. */
export const angleText = (degrees: number) => (Math.abs(degrees) > 360.05 ? t("make.turns", { count: Number((Math.abs(degrees) / 360).toFixed(1)), n: numberText(Math.abs(degrees) / 360, 1) }) : t("make.degrees", { n: numberText(degrees, 1) }));
