// A new Windows PC has no Visual C++ runtime, and some native packages need it: the keychain needs
// vcruntime140.dll, speech needs msvcp140.dll too. The app carries its own copies ("app-local", which
// Microsoft allows), taken from this computer's Windows folder. A developer's computer has them, as
// does GitHub's.
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";

// Names as they stand in a program's list of the DLLs it needs.
const RUNTIME = /(?:vcruntime140(?:_1)?|msvcp140(?:_1|_2|_atomic_wait|_codecvt_ids)?|vcomp140|concrt140)\.dll/gi;

/**
 * Puts each Visual C++ DLL a native file under `folder` needs beside that file, where Windows looks
 * first for a file Node loads, and all of them into `beside`, the folder of Kinemate.exe, where it
 * looks for anything else. Returns the names it carried.
 */
export function carryVisualCpp(folder, beside) {
  const system = path.join(process.env.SystemRoot ?? "C:\\Windows", "System32");
  const carried = new Set();
  for (const file of readdirSync(folder, { recursive: true })) {
    if (!/\.(?:node|dll)$/i.test(file)) continue;
    const here = path.dirname(path.join(folder, file));
    const needs = new Set((readFileSync(path.join(folder, file), "latin1").match(RUNTIME) ?? []).map((name) => name.toLowerCase()));
    for (const name of needs) {
      const from = path.join(system, name);
      if (!existsSync(from)) throw new Error(`${file} needs ${name}, which this computer doesn't have. Install the Visual C++ Redistributable, then build again.`);
      if (!existsSync(path.join(here, name))) copyFileSync(from, path.join(here, name));
      mkdirSync(beside, { recursive: true });
      copyFileSync(from, path.join(beside, name));
      carried.add(name);
    }
  }
  return [...carried].sort();
}
