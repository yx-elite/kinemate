import { mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { expect, it, onTestFinished } from "vitest";
import { leaveOut, PYTHON_EXTRAS, WEB_EXTRAS } from "./leave-out.mjs";

/** What is left of a folder with these files. */
function left(files: string[], extras: RegExp[]) {
  const folder = mkdtempSync(path.join(tmpdir(), "kinemate-leave-out-"));
  onTestFinished(() => rmSync(folder, { recursive: true, force: true }));
  for (const file of files) {
    mkdirSync(path.join(folder, path.dirname(file)), { recursive: true });
    writeFileSync(path.join(folder, file), "");
  }
  const gone = leaveOut(folder, extras);
  const all = readdirSync(folder, { recursive: true, withFileTypes: true }).map((entry) => ({ name: path.relative(folder, path.join(entry.parentPath, entry.name)).replaceAll("\\", "/"), file: entry.isFile() }));
  const names = all.filter((one) => one.file).map((one) => one.name);
  expect(gone).toBe(files.length - names.length);
  // No empty folder stays behind.
  for (const one of all) if (!one.file) expect(names.some((name) => name.startsWith(`${one.name}/`)), one.name).toBe(true);
  return names.sort();
}

it("keeps what runs of Python on Windows", () => {
  const runs = ["DLLs/_ssl.pyd", "Lib/os.py", "Lib/site-packages/OCP/gp.pyd", "Lib/site-packages/mcp/types.py", "Lib/site-packages/mcp-2.4.0.dist-info/METADATA", "Lib/site-packages/numpy/testing/__init__.py", "Lib/site-packages/win32/win32job.pyd", "Lib/threading.py", "python.exe", "python312.dll"];
  const extras = ["DLLs/tcl86t.dll", "DLLs/_tkinter.pyd", "Lib/tkinter/ttk.py", "Lib/turtle.py", "Lib/site-packages/OCP/gp.pyi", "Lib/site-packages/numpy/linalg/tests/test_linalg.py", "Lib/site-packages/pip/_vendor/rich/text.py", "Lib/site-packages/pip-26.3.1.dist-info/METADATA", "Lib/site-packages/win32com/client/build.py", "Scripts/pip.exe", "include/Python.h", "libs/python312.lib", "tcl/tcl8.6/init.tcl"];
  expect(left([...runs, ...extras], PYTHON_EXTRAS)).toEqual(runs.toSorted());
});

it("keeps what runs of Python on a Mac", () => {
  const runs = ["bin/python3", "bin/python3.12", "lib/libpython3.12.dylib", "lib/python3.12/os.py", "lib/python3.12/threading.py", "lib/python3.12/lib-dynload/_ssl.cpython-312-darwin.so"];
  const extras = ["bin/pip3", "bin/python3-config", "lib/libtcl9.0.dylib", "lib/libtcl9tk9.0.dylib", "lib/tcl9/9.0/http.tm", "lib/tk9.0/tk.tcl", "lib/thread3.0.6/pkgIndex.tcl", "lib/pkgconfig/python3.pc", "lib/python3.12/config-3.12-darwin/Makefile", "lib/python3.12/lib-dynload/_tkinter.cpython-312-darwin.so", "lib/python3.12/turtle.py", "share/man/man1/python3.1"];
  expect(left([...runs, ...extras], PYTHON_EXTRAS)).toEqual(runs.toSorted());
});

it("keeps what runs of the web app", () => {
  const runs = [".share-player/player.js", "apps/web/.next/server/app/page.js", "apps/web/server.js", "node_modules/koffi/src/koffi/src/static.js", "node_modules/next/dist/server/next.js"];
  const extras = ["apps/web/.next/server/app/page.js.nft.json", "apps/web/.next/server/app/page.js.map", "apps/web/src/app/layout.tsx", "apps/web/e2e/board.spec.ts", "node_modules/next/index.d.ts", "node_modules/koffi/src/koffi/src/call.cc"];
  expect(left([...runs, ...extras], WEB_EXTRAS)).toEqual(runs.toSorted());
});
