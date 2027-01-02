import type { PlanPart } from "@kinemate/schema";

// What a material weighs, by the name the plan gives it: the one table for the force sums, the parts list and the drawings.

/** kg/dm³ by words in a material's name. A name is read from its start, so "S235JR, painted" is steel: what comes first counts, and of two that start at one place the upper row. */
const TABLE: readonly (readonly [RegExp, number])[] = [
  // What is mostly something else than its name's first word says.
  [/\b(CFRP|CARBON[- ]?FIB(RE|ER))/, 1.55],
  [/\b(GFRP|GRP|GLASS[- ]?FIB(RE|ER)|FR-?4\b|G-?1[01]\b)/, 1.9],
  [/\bCAST[- ]?IRON|\b(EN-)?GJ[LSMV]\b|\bGJ[LSMV][- ]?\d|\bGGG?[- ]?\d/, 7.2],
  [/\b(CARBIDE|WIDIA|TUNGSTEN[- ]CARBIDE)/, 14.8],
  [/\bSTAINLESS|\b1\.4\d{3}|\bX\d+ ?CR|\bAISI ?[34]\d\d|\bSUS ?\d|\b(304|316|303|420)L?\b|\bV[24]A\b|\bA[24]-[78]0/, 7.9],
  [/\bTI ?-?6|\bTITAN|\b3\.7\d{3}|\bTI[- ]?GRADE|\bGRADE ?5 TI/, 4.43],
  [/\bMAGNES|\bAZ ?[39]1/, 1.8],
  [/\bALUM?INI?UM|\bALU\b|\bAL\b|\bAL ?(MG|ZN|CU|SI|MN)|\bAL ?\d{4}|\b(EN )?[- ]?AW[- ]?\d|\bEN[- ]?A[WC]\b|\b3\.[1-5]\d{3}|\b[5-7]0\d\d\b/, 2.7],
  [/\bCU ?SN|\bBRONZE|\bRG ?7|\bCC4\d\d|\bCU ?AL/, 8.8],
  [/\bCU ?ZN|\bBRASS|\bMS ?\d\d\b|\bCW6\d\d/, 8.45],
  [/\bCOPPER|\bCU\b|\bCU-|\bE-CU|\b2\.0\d{3}/, 8.9],
  [/\bZAMAK|\bZINC|\bZN ?AL/, 6.7],
  [/\bPOM\b|\bACETAL|\bDELRIN|\bPOLYOXYM/, 1.41],
  [/\bPTFE\b|\bTEFLON/, 2.18],
  [/\bPEEK\b/, 1.31],
  [/\bPMMA\b|\bACRYLIC|\bPLEXI/, 1.19],
  [/\bPET\b|\bPETG\b|\bPETP\b|\bPET-/, 1.38],
  [/\bPE\b|\bPE-|\bHDPE\b|\b(PE-)?UHMW|\bPOLYETHYLENE/, 0.95],
  [/\bPP\b|\bPP-|\bPOLYPROPYLENE/, 0.91],
  [/\bPVDF\b/, 1.78],
  [/\bPVC\b|\bPVC-/, 1.4],
  [/\bABS\b/, 1.05],
  [/\bPC\b|\bPOLYCARB|\bMAKROLON|\bLEXAN/, 1.2],
  [/\bPA\b|\bPA ?-?\d|\bNYLON|\bPOLYAMIDE/, 1.14],
  [/\bPUR?\b|\bTPU\b|\bPOLYURETHANE|\bVULKOLLAN|\bRUBBER|\bNBR\b|\bEPDM\b|\bNR\b/, 1.2],
  [/\bFKM\b|\bFPM\b|\bVITON/, 1.9],
  [/\bSILICONE|\bVMQ\b/, 1.15],
  [/\bPLASTIC/, 1.4],
  [/\bGLASS\b/, 2.5],
  [/\bPLYWOOD|\bBEECH|\bMULTIPLEX|\bMDF\b/, 0.7],
  [/\bCERAMIC|\bAL2O3/, 3.9],
  [/\bSTEEL|\bIRON\b|\bS[1-9]\d\d(?!\d)|\bST ?\d\d|\bC ?[1-9]\d\b|\bC[1-9]\dE|\bC[1-9]\dR|\bCF ?\d\d|\bDC ?0\d|\bDX ?5\d|\b\d{2,3} ?CR|\b\d{1,3} ?(MN|S ?MN|NI|MO|SI|V)|\b1\.[0-357-9]\d{3}|\bE ?[23]\d\d\b|\bP[2-4]\d\d[GNT]|\bSS ?400|\bQ ?[23]\d\d|\bHARDOX|\bTOOLOX/, 7.85],
];
/** A finish on top, such as "zinc-plated" or "rubber coated": it says nothing of what is under it. */
const FINISH = /\b[A-Z]+(?:[- ][A-Z]+)?[- ](?:PLATED|COATED|LINED|COVERED)\b|\b(?:GLASS|CARBON)[- ]FILLED\b/g;

/** kg/dm³ of a material by its name, or null when the name says nothing to Kinemate. */
export function densityOf(material: string): number | null {
  const name = material.toUpperCase().replaceAll("_", " ").replace(FINISH, " ");
  let [at, found] = [Infinity, null as number | null];
  for (const [words, density] of TABLE) {
    const start = name.search(words);
    if (start >= 0 && start < at) [at, found] = [start, density];
  }
  return found;
}

/** kg/dm³ by what a part looks like, for one that names no material. */
const BY_COLOUR: Partial<Record<PlanPart["colour"], number>> = { steel: 7.85, zinc: 7.85, black: 7.85, aluminium: 2.7, brass: 8.45, plastic: 1.4, rubber: 1.2, cover: 1.4, clear: 1.2 };
/** What is bought, and what the machine handles, weighs about as much as aluminium through and through. What a shop makes counts as steel: too heavy is on the safe side. */
const [THROUGH, SAFE] = [2.7, 7.85];

/** kg/dm³ of a part: of its material, and only without one by its colour. Null for a material Kinemate doesn't know. */
export const densityIn = ({ material, colour, kind }: { material: string | null } & Pick<PlanPart, "colour" | "kind">): number | null => (material?.trim() ? densityOf(material) : (BY_COLOUR[colour] ?? (kind === "made" ? SAFE : THROUGH)));

/** What the sums count with: a part of an unknown material is steel in them, and `unknownMaterials` says so. */
export const countedAs = ({ density }: { density: number | null }) => (density ?? SAFE) * 1e-6;

/** The parts whose material says nothing to Kinemate, so nobody knows what they weigh. */
export const unknownMaterials = (parts: readonly { id: string; material: string | null; density: number | null; mass: number | null }[]) =>
  parts.flatMap(({ id, material, density, mass }) =>
    density === null && mass === null ? [{ about: id, text: `Kinemate doesn't know the material "${material}", so the weight of this part is missing, and the sums count it as steel. Name it as a shop orders it, such as "S235JR", "EN AW-6082 T6" or "POM-C", or give the part its \`mass\`` }] : [],
  );
