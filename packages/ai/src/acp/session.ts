import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import type { InitializeResponse, McpServerStdio, SessionConfigOption } from "@agentclientprotocol/sdk/unstable";
import { t } from "@kinemate/words";
import { isObject } from "../program-lines.ts";
import { RUN_INSTRUCTIONS } from "../run-prompt.ts";
import { TOOLBOX } from "../tools.ts";
import { type AcpProgram, ACP_PROGRAMS } from "./programs.ts";

/** The first line of an instructions file Kinemate writes, so it knows the file is its own. */
const MARK = "<!-- Kinora's instructions. Kinemate writes this file before every run: changes are lost. -->";

/** The tool box as an MCP server the program starts, exactly as the Claude Code adapter starts it. */
export function toolboxServer(python: string, folder: string): McpServerStdio {
  return { name: TOOLBOX, command: python, args: ["-m", "kinemate_toolbox", folder], env: [{ name: "PYTHONUTF8", value: "1" }] };
}

/** The value at `keys` inside `value`, or undefined. */
function at(value: unknown, keys: readonly string[]): unknown {
  return keys.reduce<unknown>((inside, key) => (isObject(inside) ? inside[key] : undefined), value);
}

/** `value` placed at `keys`, such as { a: { b: value } } for ["a", "b"]. */
function nest(keys: readonly string[], value: unknown): Record<string, unknown> {
  return keys.reduceRight<Record<string, unknown>>((inside, key) => ({ [key]: inside }), value as Record<string, unknown>);
}

/** `a` and `b` merged, objects inside them too. */
function merge(a: Record<string, unknown>, b: Record<string, unknown>): Record<string, unknown> {
  const merged = { ...a };
  for (const [key, value] of Object.entries(b)) merged[key] = isObject(merged[key]) && isObject(value) ? merge(merged[key] as Record<string, unknown>, value) : value;
  return merged;
}

/** The program can't take Kinora's instructions, so the run doesn't start without them. */
export class NoInstructions extends Error {
  constructor(spec: AcpProgram) {
    super(t("ai.run.noInstructions", { program: spec.name }));
    this.name = "NoInstructions";
  }
}

/**
 * The `_meta` of `session/new`: the program's own extras and, for a program that takes them there,
 * Kinora's instructions. Throws `NoInstructions` when the program doesn't advertise the place.
 * Going on from a session gets only the extras: the program kept the instructions with it.
 */
export function sessionMeta(spec: AcpProgram, initialized: InitializeResponse, fresh: boolean, instructions = RUN_INSTRUCTIONS): { _meta?: Record<string, unknown> } {
  let meta: Record<string, unknown> = { ...spec.sessionMeta };
  if (spec.instructions.via === "session-meta") {
    if (at(initialized.agentCapabilities?._meta, spec.instructions.path) !== true) throw new NoInstructions(spec);
    if (fresh) meta = merge(meta, nest(spec.instructions.path, instructions));
  }
  return Object.keys(meta).length > 0 ? { _meta: meta } : {};
}

/**
 * Writes Kinora's instructions and the program's settings into the folder the program works in, for
 * a program that reads them from files there, and takes away such files of the other programs that
 * Kinemate wrote: a chat may have run on another program before, and some read each other's files.
 */
export async function placeInstructions(spec: AcpProgram, work: string, keyed = false, instructions = RUN_INSTRUCTIONS): Promise<void> {
  const own = ownFiles(spec, instructions, keyed);
  const others = new Set(Object.values(ACP_PROGRAMS).flatMap((program) => [...ownFiles(program).keys()]));
  for (const file of others) {
    if (own.has(file)) continue;
    const place = path.join(work, file);
    const text = await readFile(place, "utf8").catch(() => "");
    if (text.startsWith(MARK) || text.startsWith(SETTINGS_MARK)) await rm(place, { force: true });
  }
  await writeFiles(own, work);
}

/** Writes only the program's settings into a folder, such as the empty one a check runs in. `keyed`: it runs with a saved API key. */
export async function placeSettings(spec: AcpProgram, folder: string, keyed = false): Promise<void> {
  await writeFiles(ownFiles(spec, null, keyed), folder);
}

/**
 * The arguments the program starts with in `work`. With a key, a program that needs a settings folder
 * of its own for it (`apiKey.ownFolder`) gets one inside `work`, written first, and is pointed at it.
 */
export async function launchArgs(spec: AcpProgram, work: string, apiKey?: string): Promise<string[]> {
  const own = apiKey ? spec.apiKey?.ownFolder : undefined;
  if (!own) return [...spec.args];
  const folder = path.join(work, `${spec.kind}-key`);
  await writeFiles(new Map([[path.join(...own.file), `${JSON.stringify(own.settings, null, 2)}\n`]]), folder);
  return [...spec.args, ...own.args(folder)];
}

async function writeFiles(files: Map<string, string>, folder: string): Promise<void> {
  for (const [file, text] of files) {
    await mkdir(path.dirname(path.join(folder, file)), { recursive: true });
    await writeFile(path.join(folder, file), text, { mode: 0o600 });
  }
}

/** The first line of a settings file Kinemate writes, as a comment the program reads past. */
const SETTINGS_MARK = "// Kinemate writes this file before every run: changes are lost.";

/** The files a program reads from the folder it works in, by their path there, with what Kinemate writes into them: with a key, its key settings too. */
function ownFiles(spec: AcpProgram, instructions: string | null = RUN_INSTRUCTIONS, keyed = false): Map<string, string> {
  const files = new Map<string, string>();
  if (instructions !== null && spec.instructions.via === "folder-file") files.set(spec.instructions.file, `${MARK}\n\n${instructions}\n`);
  const settings = keyed && spec.apiKey?.settings ? merge({ ...spec.folderSettings?.settings }, spec.apiKey.settings) : spec.folderSettings?.settings;
  if (spec.folderSettings && settings) files.set(path.join(...spec.folderSettings.file), `${SETTINGS_MARK}\n${JSON.stringify(settings, null, 2)}\n`);
  return files;
}

/** How the session can go on, by what the program advertised: Kinemate's choice first, else the other. */
export function goOnWith(spec: AcpProgram, initialized: InitializeResponse): "resume" | "load" | undefined {
  const caps = initialized.agentCapabilities;
  const offers = { resume: isObject(caps?.sessionCapabilities) && isObject(caps.sessionCapabilities.resume), load: caps?.loadSession === true };
  const other = spec.resumeWith === "resume" ? "load" : "resume";
  return offers[spec.resumeWith] ? spec.resumeWith : offers[other] ? other : undefined;
}

/** A choice the program offers, such as the model, by its category or its id. */
export function configOption(options: readonly SessionConfigOption[] | null | undefined, category: string): Extract<SessionConfigOption, { type: "select" }> | undefined {
  const found = (options ?? []).find((option) => option.category === category || option.id === category);
  return found?.type === "select" ? found : undefined;
}

/** The values of a choice the program offers, flat, with their names. */
export function choices(option: Extract<SessionConfigOption, { type: "select" }> | undefined): { value: string; name: string; description?: string | null }[] {
  if (!option) return [];
  return option.options.flatMap((entry) => ("options" in entry ? entry.options : [entry]));
}
