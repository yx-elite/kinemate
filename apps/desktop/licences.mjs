import { isUtf8 } from "node:buffer";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";

// Finds the licence of every package the app carries, and joins their texts into one file. build-notices.mjs
// says which packages those are. What has no licence, or one that is not in these two lists, stops the build.

/** The licences we take from anyone: use it, change it and pass it on, as long as its text comes along. */
const ALLOWED = new Set(
  ("MIT MIT-0 MIT-CMU MIT-Modern-Variant ISC 0BSD BSD-2-Clause BSD-3-Clause BSD-3-Clause-Open-MPI Apache-2.0 BlueOak-1.0.0 BSL-1.0 CC0-1.0 CC-BY-4.0 OFL-1.1 PSF-2.0 Python-2.0 " +
    "Unlicense Zlib Unicode-3.0 Unicode-DFS-2016 X11 HPND-sell-variant TCL FTL IJG Minpack AOM-Patent libpng-2.0 libtiff bzip2-1.0.6 blessing").split(" "),
).add("Public domain");

/** Everything else, one by one, and only in the package it was looked at in: each under exactly this licence. */
const BY_NAME = {
  mediabunny: "MPL-2.0",
  "@anthropic-ai/claude-agent-sdk": "SEE LICENSE IN README.md",
  "@img/sharp-libvips-darwin-arm64": "LGPL-3.0-or-later",
  "@img/sharp-win32-x64": "Apache-2.0 AND LGPL-3.0-or-later",
  "libvips in sharp-libvips": "LGPL-3.0-or-later",
  "libheif in sharp-libvips": "LGPL-3.0-or-later",
  "libexif in sharp-libvips": "LGPL-2.1-or-later",
  "FriBidi in sharp-libvips": "LGPL-2.1-or-later",
  "GLib in sharp-libvips": "LGPL-2.1-or-later",
  "librsvg in sharp-libvips": "LGPL-2.1-or-later",
  "Pango in sharp-libvips": "LGPL-2.0-or-later",
  "proxy-libintl in sharp-libvips": "LGPL-2.0-or-later",
  "cairo in sharp-libvips": "MPL-1.1",
  "cadquery-ocp-novtk": "Apache-2.0 AND LGPL-2.1-only WITH OCCT-exception-1.0",
  "Open CASCADE Technology in cadquery-ocp-novtk": "LGPL-2.1-only WITH OCCT-exception-1.0",
  "FreeImage in cadquery-ocp-novtk": "FreeImage",
  "LibRaw in cadquery-ocp-novtk": "LGPL-2.1-only",
  "certifi in pip": "MPL-2.0",
  // Its exception lets a program that GCC built carry it under any terms. Without it, GPL is never fine.
  "GCC runtime library in numpy": "GPL-3.0-or-later WITH GCC-exception-3.1",
  "Microsoft Visual C++ runtime in Windows": "Microsoft's own terms",
};

/** What Python packages write for a licence when they don't use its short name. */
const PYTHON_NAMES = { BSD: "BSD-3-Clause", "BSD License": "BSD-3-Clause", "MIT License": "MIT", "Apache Software License": "Apache-2.0", PSF: "PSF-2.0", "Python Software Foundation License": "PSF-2.0" };

const LICENCE_FILE = /(?:^|[-._])(?:licen[sc]es?|copying|copyright(?:notice)?|notices?|unlicense|patents|legal)(?:[-._]|$)/i;
// Files that hold no plain text to join. Microsoft's licence comes as Word files too, beside its .txt.
const NO_TEXT = /\.(?:[cm]?[jt]sx?|map|json|pyc?|html?|css|node|png|svg|docx|rtf)$/i;
const STANDARD = path.join(import.meta.dirname, "licences", "standard");
/** The text of a file. An old one, such as FreeImage's copy of the GPL, may be in Windows' Western letters. */
const read = (file) => {
  const bytes = readFileSync(file);
  return isUtf8(bytes) ? bytes.toString() : new TextDecoder("windows-1252").decode(bytes);
};
const isLicence = (file) => !NO_TEXT.test(file) && (LICENCE_FILE.test(path.basename(file)) || /(?:^|[\\/])licenses[\\/]/i.test(file));

/**
 * The licences to follow for an expression such as "(MIT OR Apache-2.0) AND Zlib": the first choice of
 * each OR that is allowed, or undefined when none is.
 */
export function chosen(expression) {
  const words = expression.replaceAll("/", " OR ").match(/[()]|[^()\s]+(?: domain)?/g) ?? [];
  const one = () => {
    const word = words.shift();
    if (word === "(") {
      const inside = any();
      words.shift();
      return inside;
    }
    // An exception, such as LLVM's, only takes duties away.
    if (words[0] === "WITH") words.splice(0, 2);
    return ALLOWED.has(word) ? [word] : undefined;
  };
  const all = () => {
    let found = one();
    while (words[0] === "AND") {
      words.shift();
      const next = one();
      found = found && next && [...found, ...next];
    }
    return found;
  };
  const any = () => {
    let found = all();
    while (words[0] === "OR") {
      words.shift();
      const next = all();
      found ??= next;
    }
    return found;
  };
  return any();
}

/** The files with a licence in a package, and the packages copied into it that name a licence but bring no file. */
function filesIn(folder, inside = "") {
  const entries = readdirSync(path.join(folder, inside), { withFileTypes: true });
  const texts = entries.filter((entry) => entry.isFile() && isLicence(path.join(inside, entry.name))).map((entry) => ({ where: path.join(inside, entry.name), text: read(path.join(folder, inside, entry.name)) }));
  const copied = [];
  if (inside && texts.length === 0 && entries.some((entry) => entry.name === "package.json")) {
    const { name, version, license, author } = JSON.parse(read(path.join(folder, inside, "package.json")));
    if (name && typeof license === "string") copied.push({ name, version, licence: license, author: person(author), texts });
  }
  for (const entry of entries) {
    if (!entry.isDirectory() || entry.name === "node_modules") continue;
    const deeper = filesIn(folder, path.join(inside, entry.name));
    texts.push(...deeper.texts);
    copied.push(...deeper.copied);
  }
  return { texts, copied };
}

const person = (author) => (typeof author === "object" ? author?.name : author)?.replace(/\s*[<(].*$/, "");

/** The page of a package's source, from how npm writes it: "git+https://github.com/a/b.git", "github:a/b" or "a/b". */
function web(repository) {
  const url = (typeof repository === "object" ? repository.url : repository)?.replace(/^git\+|\.git$/g, "").replace(/^(?:git|ssh):\/\/(?:git@)?/, "https://");
  return url && !url.includes("://") ? `https://github.com/${url.replace(/^github:/, "")}` : url;
}

/** An npm package in its folder, with the ones copied into it. `licence` is what pnpm says when the package itself doesn't. */
export function npmPackage(folder, licence) {
  const about = JSON.parse(read(path.join(folder, "package.json")));
  const { texts, copied } = filesIn(folder);
  const name = `${about.name} ${about.version}`;
  return [
    { name: about.name, version: about.version, licence: typeof about.license === "string" ? about.license : licence, author: person(about.author ?? about.contributors?.[0]), source: web(about.repository), texts },
    ...copied.map((other) => ({ ...other, in: name })),
  ];
}

/** Every package in a Python's site-packages, with what is built into them: the Rust ones they list in `sboms`, and those numpy names in its licence file. */
export function pythonPackages(site) {
  return readdirSync(site)
    .filter((entry) => entry.endsWith(".dist-info") && !entry.startsWith("kinemate"))
    .flatMap((info) => {
      const about = read(path.join(site, info, "METADATA")).replaceAll("\r", "").split("\n\n")[0];
      const field = (key) => about.match(new RegExp(`^${key}: (.+)$`, "m"))?.[1].trim();
      const declared = field("License-Expression") ?? field("License") ?? field("Classifier: License :: OSI Approved :");
      // The list of its files can also name some that are gone.
      const files = read(path.join(site, info, "RECORD")).split(/\r?\n/).map((line) => line.replace(/^"|"?,[^,]*,[^,]*$/g, ""));
      const texts = files.filter((file) => isLicence(file) && existsSync(path.join(site, file))).map((file) => ({ where: file, text: read(path.join(site, file)) }));
      const whole = { name: field("Name"), version: field("Version"), licence: PYTHON_NAMES[declared] ?? declared, author: field("Author"), texts };
      const sboms = path.join(site, info, "sboms");
      const built = (existsSync(sboms) ? readdirSync(sboms) : []).sort().flatMap((file) => JSON.parse(read(path.join(sboms, file))).components ?? []);
      const parts = built.filter((part) => part.scope !== "excluded").map((part) => ({ in: `${whole.name} ${whole.version}`, name: part.name, version: part.version, licence: part.licenses?.[0]?.expression ?? part.licenses?.[0]?.license?.id, author: person(part.author), texts: [] }));
// numpy names them on every system, with their files, which only some systems have.
      const named = texts.flatMap((file) =>
        [...file.text.replaceAll("\r", "").matchAll(/^Name: (.+)\nFiles: (.+)\n(?:\w+: .+\n)*?License: (.+)$/gm)]
          .filter(([, , files]) => existsSync(path.join(site, path.dirname(files.replaceAll("\\", "/")))))
          .map(([, name, , licence]) => ({ in: `${whole.name} ${whole.version}`, name, licence, texts: [file] })),
      );
      return [whole, ...parts, ...named];
    });
}

/** The libraries that ship inside other packages with no licence text: licences/libraries.json, written by hand. */
export function handKept(folder = path.join(import.meta.dirname, "licences")) {
  return JSON.parse(read(path.join(folder, "libraries.json"))).map((library) => ({ ...library, texts: library.texts.map((file) => ({ where: file, text: read(path.join(folder, file)) })) }));
}

/**
 * Checks every package and gives one text: the list of them, then each licence once, with the packages it is
 * for over it. The same packages always give the same text. Throws with every package that has no licence we take.
 */
export function joined(packages) {
  const problems = [];
  const texts = new Map();
  const lines = new Map();
  const full = ({ name, version }) => [name, version].filter(Boolean).join(" ");
  for (const one of packages) {
    const { name, licence, author, source } = one;
    const label = one.in ? `${full(one)} (in ${one.in})` : full(one);
    const terms = licence && chosen(licence);
    const known = BY_NAME[one.in ? `${name} in ${one.in.split(" ")[0]}` : name];
    if (!licence && one.texts.length === 0) problems.push(`${label} has no licence: none in its files, and it names none.`);
    else if (!terms && (!licence || known !== licence)) problems.push(`${label} has a licence we have not said yes to: ${licence ?? "it names none, so read its files"}.`);
    else if (!terms && one.texts.length === 0) problems.push(`${label} brings no text of its licence, ${licence}.`);
    else {
      // A file such as NOTICE or a list of others' licences is not the package's own licence.
      const own = one.texts.some(({ where }) => !/notice|third.?party|patents/i.test(path.basename(where)));
      const standard = own ? [] : (terms ?? []).map((id) => ({ id, file: path.join(STANDARD, `${id}.txt`) }));
      for (const { id, file } of standard) {
        if (existsSync(file)) add(read(file), author ? `${label}, by ${author}` : label);
        else problems.push(`${label} brings no text of its licence, ${id}. Add the standard one as licences/standard/${id}.txt.`);
      }
      for (const { text } of one.texts) add(text, label);
      lines.set(label, `  ${label}: ${licence}${source ? `, ${source}` : ""}`);
    }
  }
  if (problems.length > 0) throw new Error(`The app can't ship like this:\n\n${[...new Set(problems)].sort(byName).join("\n")}\n\nThe licences we take are in apps/desktop/licences.mjs.`);

  function add(text, label) {
    const clean = text.replaceAll("\r", "").replace(/[ \t\f]+$/gm, "").trim();
    // The same words with other line breaks are the same licence.
    const key = clean.replace(/\s+/g, " ");
    const same = texts.get(key);
    if (same) {
      same.labels.add(label);
      if (clean < same.clean) same.clean = clean;
    } else texts.set(key, { clean, labels: new Set([label]) });
  }
  const list = [...lines.values()].sort(byName);
  const parts = [...texts.values()].map(({ clean, labels }) => ({ clean, title: [...labels].sort(byName).join("\n") }));
  parts.sort((a, b) => byName(a.title, b.title) || byName(a.clean, b.clean));
  return { count: list.length, text: [`${list.length} packages and libraries:\n\n${list.join("\n")}`, ...parts.map(({ title, clean }) => `${title}\n${"-".repeat(80)}\n\n${clean}`)].join(`\n\n${"=".repeat(80)}\n`) };
}

/** An order that is the same on every computer, whatever its language. */
const byName = (a, b) => (a.toLowerCase() < b.toLowerCase() ? -1 : a.toLowerCase() > b.toLowerCase() ? 1 : a < b ? -1 : a > b ? 1 : 0);
