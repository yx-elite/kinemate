import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { chosen, handKept, joined, npmPackage, pythonPackages } from "./licences.mjs";

const folders: string[] = [];
afterEach(() => folders.splice(0).forEach((folder) => rmSync(folder, { recursive: true, force: true })));

/** A folder with these files, by their path in it. */
function folderOf(files: Record<string, string>) {
  const folder = mkdtempSync(path.join(tmpdir(), "kinemate-licences-"));
  folders.push(folder);
  for (const [name, text] of Object.entries(files)) {
    mkdirSync(path.dirname(path.join(folder, name)), { recursive: true });
    writeFileSync(path.join(folder, name), text);
  }
  return folder;
}
const npm = (about: object, files: Record<string, string> = {}) => npmPackage(folderOf({ "package.json": JSON.stringify(about), ...files }), undefined);

describe("the licences of what the app carries", () => {
  it("takes a package's own licence and its NOTICE, and gives one text for all that share it", () => {
    const belt = npm({ name: "belt", version: "1.0.0", license: "MIT" }, { LICENSE: "Free to use.\nBy Ada.", "NOTICE.txt": "Belt says hello." });
    // The same words, with the line ends of Windows and another line break.
    const arm = npm({ name: "arm", version: "2.0.0", license: "MIT" }, { "licence.md": "Free to use. By\r\nAda.\r\n", "src/licence.ts": "not a licence" });
    const { count, text } = joined([...belt, ...arm]);
    expect(count).toBe(2);
    expect(text).toContain("  arm 2.0.0: MIT\n  belt 1.0.0: MIT\n");
    expect(text.match(/Free to use/g)).toHaveLength(1);
    expect(text).toMatch(/arm 2\.0\.0\nbelt 1\.0\.0\n-+\n\nFree to use/);
    expect(text).toContain("Belt says hello.");
    expect(text).not.toContain("not a licence");
    expect(joined([...arm, ...belt]).text).toBe(text);
  });

  it("gives a package with no file the standard text of its licence, with its author", () => {
    const { text } = joined(npm({ name: "bare", version: "1.0.0", license: "MIT", author: "Ada <ada@example.com>" }));
    expect(text).toMatch(/bare 1\.0\.0, by Ada\n-+\n\nMIT License/);
    expect(text).toContain("Permission is hereby granted, free of charge");
  });

  it("reads a text in Windows' Western letters", () => {
    const folder = folderOf({ "package.json": JSON.stringify({ name: "old", version: "1.0.0", license: "MIT" }) });
    writeFileSync(path.join(folder, "LICENSE"), Buffer.from("\x93Free\x94 to use.", "latin1"));
    expect(joined(npmPackage(folder, undefined)).text).toContain("\u201cFree\u201d to use.");
  });

  it("finds the packages copied into another one", () => {
    const { text } = joined(npm({ name: "big", version: "1.0.0", license: "MIT" }, { LICENSE: "Big.", "dist/small/package.json": JSON.stringify({ name: "small", license: "MIT" }), "dist/other/LICENSE": "Other's words." }));
    expect(text).toContain("  small (in big 1.0.0): MIT");
    expect(text).toContain("Other's words.");
  });

  it("fails with every package that has no licence, or one we have not said yes to", () => {
    const wrong = [...npm({ name: "none", version: "1.0.0" }), ...npm({ name: "strict", version: "2.0.0", license: "AGPL-3.0-only" }, { LICENSE: "AGPL" })];
    expect(() => joined(wrong)).toThrow(/none 1\.0\.0 has no licence.*\nstrict 2\.0\.0 has a licence we have not said yes to: AGPL-3\.0-only/);
    // A file whose licence nobody named is not enough.
    expect(() => joined(npm({ name: "unnamed", version: "1.0.0" }, { LICENSE: "Who knows." }))).toThrow(/unnamed 1\.0\.0 .*names none/);
  });

  it("takes an exception only in its own package and under exactly its licence", () => {
    const gcc = (licence: string, inside: string) => () => joined([{ in: inside, name: "GCC runtime library", licence, texts: [{ where: "LICENSE", text: "GPL" }] }]);
    expect(gcc("GPL-3.0-or-later WITH GCC-exception-3.1", "numpy 2.5.5")).not.toThrow();
    expect(gcc("GPL-3.0-or-later", "numpy 2.5.5")).toThrow(/not said yes/);
    expect(gcc("GPL-3.0-or-later WITH GCC-exception-3.1", "scipy 1.0.0")).toThrow(/not said yes/);
  });

  it("follows the first choice we take", () => {
    expect(chosen("GPL-2.0-only OR MIT")).toEqual(["MIT"]);
    expect(chosen("(GPL-3.0-only OR Apache-2.0 WITH LLVM-exception) AND Zlib")).toEqual(["Apache-2.0", "Zlib"]);
    expect(chosen("MIT AND GPL-3.0-only")).toBeUndefined();
    expect(chosen("MIT/Apache-2.0")).toEqual(["MIT"]);
  });

  it("reads Python packages and what is built into them", () => {
    const info = "gear-1.0.dist-info";
    const site = folderOf({
      [`${info}/METADATA`]: "Name: gear\nVersion: 1.0\nLicense: BSD\n\nLicense: GPL is only a word here",
      [`${info}/RECORD`]: `${info}/licenses/LICENSE.txt,sha256=x,10\n${info}/licenses/LICENSE.RTF,,\ngear/LICENSE,,\n`,
      [`${info}/licenses/LICENSE.txt`]: "Gear's words.\nName: tooth\nFiles: gear.libs\\tooth.dll\nLicense: MIT\nName: gone\nFiles: other/gone.so\nLicense: GPL-3.0-only\n",
      [`${info}/licenses/LICENSE.RTF`]: "{\\rtf1 the same words for Word}",
      "gear.libs/tooth.dll": "",
      [`${info}/sboms/rust.json`]: JSON.stringify({ components: [{ name: "crate", version: "3.0", licenses: [{ expression: "MIT" }] }, { name: "tool", scope: "excluded" }] }),
    });
    const { text } = joined(pythonPackages(site));
    expect(text).toContain("  crate 3.0 (in gear 1.0): MIT\n  gear 1.0: BSD-3-Clause\n  tooth (in gear 1.0): MIT\n");
    expect(text).not.toContain("gone (in");
    expect(text).not.toContain("rtf1");
  });

  it("has a licence we take, a text and a source for every library kept by hand", () => {
    const libraries = handKept();
    expect(joined(libraries).count).toBe(libraries.length);
    for (const { name, source } of libraries) expect(source, name).toMatch(/^https:\/\//);
  });
});
