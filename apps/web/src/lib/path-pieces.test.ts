import { expect, it } from "vitest";
import { pathPieces } from "./path-pieces";

it.each([
  ["C:\\Users\\ana\\Documents", "C:\\Users\\", "ana", "\\Documents"],
  ["/Users/alexandra/Documents", "/Users/al", "exandra", "/Documents"],
  ["\\\\server\\projects\\2026\\cells", "\\\\server\\", "projects\\2026", "\\cells"],
  // A sign of several characters stays whole.
  ["/Users/a👩‍🔧nna/Documents", "/Users/a", "👩‍🔧nna", "/Documents"],
  ["/Users/a𠮷nna/Documents", "/Users/a", "𠮷nna", "/Documents"],
  // Too short to cut in its middle.
  ["/Users/ana/Documents", "/Users/ana", "", "/Documents"],
  ["C:\\Jobs", "C:", "", "\\Jobs"],
  ["/Jobs/", "", "", "/Jobs/"],
  ["D:\\", "", "", "D:\\"],
  ["/", "", "", "/"],
])("shows %s by its start and its last folder", (path, start, middle, end) => {
  expect(pathPieces(path)).toEqual({ start, middle, end });
});
