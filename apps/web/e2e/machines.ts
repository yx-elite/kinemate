import { execFileSync } from "node:child_process";
import { writeFile } from "node:fs/promises";
import path from "node:path";
import { testMachines } from "../playwright.config";

/** A test machine built from code: "conveyor", or "cell", the pick-and-place cell that is no conveyor. "cell-rev02" is that cell after a designer's changes, and "line" a long line for speed. */
type Machine = "conveyor" | "line" | "cell" | "cell-rev02";

/** A test machine's STEP file and its truth file. */
export const machineFiles = (machine: Machine) => ({ step: path.join(testMachines, `test-${machine}.step`), truth: path.join(testMachines, `test-${machine}.truth.json`) });

export const { step: conveyor, truth: conveyorTruth } = machineFiles("conveyor");

/** Builds a test machine and its truth file from code, so no customer file is needed. */
export const makeMachine = (machine: Machine) => execFileSync("uv", ["run", "kinemate-make-test-machine", machine, "--out", testMachines], { cwd: path.resolve("..", ".."), stdio: "inherit" });
export const makeConveyor = () => makeMachine("conveyor");

/**
 * A small STEP file in `folder` that tells the stand-in worker of the second helper what to do with it: "ok" makes a model of
 * one cube in a moment.
 */
export async function standInFile(folder: string, mode: "ok" | "hang" | "crash" = "ok"): Promise<string> {
  const file = path.join(folder, `${mode}.step`);
  await writeFile(file, `ISO-10303-21;\nHEADER;\n/* stand-in: ${mode} */\nENDSEC;\nDATA;\nENDSEC;\nEND-ISO-10303-21;\n`);
  return file;
}
