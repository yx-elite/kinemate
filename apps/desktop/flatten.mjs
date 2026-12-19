import { cpSync, existsSync, lstatSync, readdirSync, readFileSync, realpathSync, rmSync } from "node:fs";
import path from "node:path";

/**
 * Turns pnpm's layout, where packages find each other through links, into one plain node_modules
 * folder with real copies, the way npm lays it out. Installers keep no links (the Windows one turns
 * them into copies in the wrong place, so Next.js can't find its own packages), and a plain folder
 * works the same everywhere. One version of each package sits in the shared folder; a package that
 * needs another version gets its own copy inside its folder, where Node looks first.
 *
 * Next.js copies only the files it sees the code use. A package with native files comes whole from
 * `installed`, the repo's own pnpm store, because the system loads some of its files unseen: the
 * speech library loads four more beside it.
 */
export function flatten(folder, installed) {
  const modules = path.join(folder, "node_modules");
  const store = path.join(modules, ".pnpm");
  // Each store entry holds one package (a real folder) and links to the packages it uses.
  const entries = readdirSync(store)
    .filter((entry) => entry !== "node_modules")
    .flatMap((entry) => {
      const dir = path.join(store, entry, "node_modules");
      const names = packagesIn(dir);
      const own = names.filter((name) => !lstatSync(path.join(dir, name)).isSymbolicLink());
      const uses = names.filter((name) => !own.includes(name)).map((name) => ({ name, at: realpathSync(path.join(dir, name)) }));
      return own.map((name) => {
        const traced = realpathSync(path.join(dir, name));
        return { name, traced, at: whole(path.join(installed, entry, "node_modules", name)) ?? traced, uses };
      });
    });

  // The shared version: the one pnpm hoisted for Next.js, else the first one found.
  const shared = new Map();
  const hoisted = path.join(store, "node_modules");
  for (const name of packagesIn(hoisted)) shared.set(name, version(realpathSync(path.join(hoisted, name))));
  for (const entry of entries) if (!shared.has(entry.name)) shared.set(entry.name, version(entry.at));

  for (const entry of entries) {
    if (version(entry.at) !== shared.get(entry.name)) continue;
    const home = path.join(modules, entry.name);
    cpSync(entry.at, home, { recursive: true, dereference: true });
    for (const used of entry.uses) {
      if (version(used.at) === shared.get(used.name)) continue;
      cpSync(used.at, path.join(home, "node_modules", used.name), { recursive: true, dereference: true });
      const deeper = entries.find((other) => other.traced === used.at)?.uses ?? [];
      const clash = deeper.find((inner) => version(inner.at) !== shared.get(inner.name));
      if (clash) throw new Error(`${used.name} in the desktop app needs ${clash.name} ${version(clash.at)}, a third layer the flat layout doesn't handle.`);
    }
  }

  // Next.js points at the packages that load native code under names of its own: real copies too.
  const named = path.join(folder, "apps", "web", ".next", "node_modules");
  for (const name of existsSync(named) ? packagesIn(named) : []) {
    const link = path.join(named, name);
    if (!lstatSync(link).isSymbolicLink()) continue;
    const target = realpathSync(link);
    rmSync(link);
    cpSync(target, link, { recursive: true, dereference: true });
  }
  rmSync(store, { recursive: true });
  // The web app's own node_modules holds only links to packages now in the folder above it.
  rmSync(path.join(folder, "apps", "web", "node_modules"), { recursive: true, force: true });
  const left = readdirSync(folder, { recursive: true }).filter((file) => lstatSync(path.join(folder, file)).isSymbolicLink());
  if (left.length > 0) throw new Error(`The desktop app still holds links, which installers drop: ${left.join(", ")}`);
}

/** The folder itself when it is a package with native files, which must come whole. */
function whole(folder) {
  if (!existsSync(folder)) return undefined;
  const native = readdirSync(folder, { recursive: true }).some((file) => /\.(?:node|dylib|dll|so)$/.test(file));
  return native ? realpathSync(folder) : undefined;
}

/** The packages in a node_modules folder, with their scope: "next", "@swc/helpers". */
function packagesIn(modules) {
  if (!existsSync(modules)) return [];
  return readdirSync(modules)
    .filter((name) => !name.startsWith("."))
    .flatMap((name) => (name.startsWith("@") ? readdirSync(path.join(modules, name)).map((inner) => `${name}/${inner}`) : [name]));
}

function version(folder) {
  return JSON.parse(readFileSync(path.join(folder, "package.json"), "utf8")).version;
}
