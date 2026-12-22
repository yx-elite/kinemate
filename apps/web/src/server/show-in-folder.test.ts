import path from "node:path";
import { expect, it } from "vitest";
import { showCommand } from "./show-in-folder";

const file = path.join("Line A, left", "exports", "Conveyor v003.html");

it("selects the file in Finder and Explorer, and opens its folder on Linux", () => {
  expect(showCommand("darwin", file)).toEqual(["/usr/bin/open", ["-R", file]]);
  // Explorer splits what it is told at a comma, unless the path stands in quotes.
  expect(showCommand("win32", file)).toEqual(["explorer.exe", [`/select,"${file}"`]]);
  expect(showCommand("linux", file)).toEqual(["xdg-open", [path.join("Line A, left", "exports")]]);
});
