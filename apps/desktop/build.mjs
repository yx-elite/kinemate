// Builds the web app as a standalone folder for the desktop app: the helper with only the files it
// needs, plus the page files and pictures, which Next.js leaves out of it.
import { execFileSync } from "node:child_process";
import { cpSync, rmSync } from "node:fs";
import path from "node:path";

const web = path.join(import.meta.dirname, "..", "web");
const standalone = path.join(web, ".next", "standalone", "apps", "web");

rmSync(path.join(web, ".next", "standalone"), { recursive: true, force: true });
execFileSync("pnpm", ["--filter", "web", "build"], {
  env: { ...process.env, KINEMATE_DESKTOP: "1" },
  stdio: "inherit",
  shell: process.platform === "win32",
});
cpSync(path.join(web, ".next", "static"), path.join(standalone, ".next", "static"), { recursive: true });
cpSync(path.join(web, "public"), path.join(standalone, "public"), { recursive: true });
