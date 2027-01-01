// What the builds copy along but the app never uses. Every file counts: on Windows a virus scanner looks at each one
// as it is installed, so thousands of small ones make an install and an update slow.
import { readdirSync, rmdirSync, rmSync } from "node:fs";
import path from "node:path";

/** In the private Python. Paths with "/", from its own folder: `Lib` on Windows is `lib/python3.12` on a Mac. */
export const PYTHON_EXTRAS = [
  // For building programs with Python, installing packages and reading manuals.
  /^(?:include|libs|Scripts|share)\//,
  /^lib\/(?:pkgconfig|python[\d.]+\/config-[^/]+)\//,
  /^bin\/(?!python3(?:\.\d+)?$)/,
  /\/(?:ensurepip|lib2to3)\//,
  /\/site-packages\/pip(?:-[^/]+)?\//,
  // Windows and drawings of Python's own, with Tcl/Tk under them.
  /^tcl\//,
  /^lib\/(?:lib)?(?:tcl|tk|itcl|thread)\d[^/]*(?:\/|$)/,
  /\/(?:idlelib|tkinter|turtledemo)\//,
  /\/turtle\.(?:cpython-\d+\.)?pyc?$/,
  /^DLLs\/(?:tcl|tk|zlib1|_tkinter)[^/]*$/,
  /\/lib-dynload\/_tkinter[^/]*$/,
  // Types for editors, and headers and link files for C.
  /\.(?:pyi|pxd|h|hpp|lib|a)$/,
  /\/site-packages\/numpy\/(?:.+\/)?tests\//,
  // Of pywin32, mcp uses only the plain calls in `win32`.
  /\/site-packages\/(?:adodbapi|isapi|pythonwin|win32com|win32comext)\//,
  /\/site-packages\/(?:PyWin32\.chm$|win32\/(?:Demos|test)\/)/,
];

/** In the web app: our own sources and tests, which Next.js copies because a path in the code could lead there, and what only a build or an editor reads. */
export const WEB_EXTRAS = [/^apps\/web\/(?:src|e2e)\//, /\.nft\.json$/, /\.map$/, /\.d\.[cm]?ts$/, /\/koffi\/src\/.+\.(?:cc|hh|inc|S|asm)$/];

/** Deletes every file under `folder` that one of `extras` names, and each folder that is empty then. Says how many files went. */
export function leaveOut(folder, extras) {
  let gone = 0;
  const clear = (inside) => {
    const entries = readdirSync(path.join(folder, inside), { withFileTypes: true });
    let left = entries.length;
    for (const entry of entries) {
      const name = inside ? `${inside}/${entry.name}` : entry.name;
      if (entry.isDirectory()) {
        if (clear(name)) left -= 1;
      } else if (extras.some((extra) => extra.test(name))) {
        rmSync(path.join(folder, name));
        gone += 1;
        left -= 1;
      }
    }
    if (left > 0 || entries.length === 0) return false;
    rmdirSync(path.join(folder, inside));
    return true;
  };
  clear("");
  return gone;
}
