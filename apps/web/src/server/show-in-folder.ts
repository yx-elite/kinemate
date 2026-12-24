import { spawn } from "node:child_process";
import path from "node:path";
import { say } from "@kinemate/words";
import { KinemateError } from "@kinemate/workspace";

/**
 * The program that shows `file` in its folder, and what to tell it: Finder and Explorer select the
 * file, and Linux only opens the folder. Explorer reads its own command line and splits a path at a
 * comma, so the path stands in quotes there. No Windows path can hold a quote.
 */
export function showCommand(platform: NodeJS.Platform, file: string): [program: string, args: string[]] {
  if (platform === "darwin") return ["/usr/bin/open", ["-R", file]];
  if (platform === "win32") return ["explorer.exe", [`/select,"${file}"`]];
  return ["xdg-open", [path.dirname(file)]];
}

/** Shows `file` in Finder or Explorer. It doesn't wait for the window: Explorer always ends with an error code. */
export function showInFolder(file: string): Promise<void> {
  const [program, args] = showCommand(process.platform, file);
  return new Promise((resolve, reject) => {
    // Not `runProgram`, which starts programs hidden: this one is there to be seen. Without the
    // comment inside, the build takes the program for a file of its own and packs the whole repo.
    const child = spawn(/*turbopackIgnore: true*/ program, args, { stdio: "ignore", windowsVerbatimArguments: true });
    child.on("spawn", resolve);
    child.on("error", () => reject(new KinemateError("NO_FILE_MANAGER", say("errors.noFileManager"))));
  });
}
