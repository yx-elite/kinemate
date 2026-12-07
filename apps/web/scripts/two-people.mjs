// Runs the built app twice, as Engineer A and Engineer B on two pretend computers, for testing teamwork by hand.
// Usage: pnpm build, then pnpm two-people. Ctrl+C stops both. See docs/manual-testing.md.
import { spawn } from "node:child_process";
import { existsSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const web = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const data = path.join(web, "..", "..", ".cache", "manual-test");
const next = createRequire(path.join(web, "package.json")).resolve("next/dist/bin/next");

if (!existsSync(path.join(web, ".next", "BUILD_ID"))) {
  console.error("No build found. Run `pnpm build` first.");
  process.exit(1);
}

const people = [
  { user: "Engineer A", computer: "Computer A", port: 3301, folder: "engineer-a" },
  { user: "Engineer B", computer: "Computer B", port: 3302, folder: "engineer-b" },
];

mkdirSync(path.join(data, "shared"), { recursive: true });
const children = people.map(({ user, computer, port, folder }) => {
  const home = path.join(data, folder);
  mkdirSync(home, { recursive: true });
  const child = spawn(process.execPath, [next, "start", "-H", "127.0.0.1", "--port", String(port)], {
    cwd: web,
    stdio: ["ignore", "ignore", "inherit"],
    env: { ...process.env, KINEMATE_HOME: home, KINEMATE_USER: user, KINEMATE_COMPUTER: computer },
  });
  console.log(`${user}: http://127.0.0.1:${port}  (process ${child.pid})`);
  return child;
});
console.log(`Put shared workspaces in ${path.join(data, "shared")}`);

const stop = () => {
  for (const child of children) child.kill();
  process.exit(0);
};
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
