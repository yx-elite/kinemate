// Builds the page of a shared file into .share-player/: player.js and player.css, which every file
// holds, and the photo of each room beside them, of which a file holds the one that lights its
// machine. `pnpm dev` and `pnpm build` run it first. See docs/share.md.
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { compile, optimize } from "@tailwindcss/node";
import { Scanner } from "@tailwindcss/oxide";
import { build } from "esbuild";
import { onlyUsedTexts } from "../../../packages/words/scripts/only-used-texts.mjs";

const here = import.meta.dirname;
const web = path.join(here, "..");
const dist = path.join(web, ".share-player");
/** The browsers of the last few years: the oldest that unpack gzip themselves. */
const target = ["chrome111", "firefox113", "safari16.4"];
const PHOTO = /^@pmndrs\/assets\/hdri\/(.+)\.exr$/;
/** The photos the player can ask for, by their file name. */
const photos = new Set();

rmSync(dist, { recursive: true, force: true });
mkdirSync(path.join(dist, "rooms"), { recursive: true });

/** @type {import("esbuild").BuildOptions} */
const player = {
  entryPoints: { player: path.join(here, "main.tsx") },
  outdir: dist,
  bundle: true,
  minify: true,
  // Chinese as it is: written as codes it would take twice the room.
  charset: "utf8",
  format: "iife",
  jsx: "automatic",
  target,
  alias: { "@": path.join(web, "src") },
  metafile: true,
  define: { "process.env.NODE_ENV": '"production"' },
  legalComments: "none",
  logLevel: "warning",
  plugins: [
    {
      // Zod carries its messages in fifty languages, a quarter of a megabyte. The player shows none of them.
      name: "one-language",
      setup(on) {
        on.onLoad({ filter: /[\\/]zod[\\/]v4[\\/]locales[\\/]index\.js$/ }, () => ({ contents: 'export { default as en } from "./en.js";' }));
      },
    },
    {
      name: "rooms",
      setup(on) {
        // A file holds one room at most, so the player reads it from the page instead of holding all of them.
        on.onResolve({ filter: PHOTO }, ({ path: asked }) => {
          photos.add(PHOTO.exec(asked)[1]);
          return { path: asked, namespace: "room" };
        });
        on.onLoad({ filter: /.*/, namespace: "room" }, () => ({ contents: 'export default JSON.parse(document.getElementById("room").textContent);' }));
      },
    },
  ],
};
// Built once to see which texts it shows, and then with only those in it.
const { outputFiles } = await build({ ...player, write: false });
const { metafile } = await build({ ...player, plugins: [...player.plugins, onlyUsedTexts(outputFiles[0].text)] });

for (const photo of photos) writeFileSync(path.join(dist, "rooms", photo), (await import(`@pmndrs/assets/hdri/${photo}.exr.js`)).default);

// Only the classes the page itself uses: those in the files that went into the player.
const files = Object.keys(metafile.inputs).filter((file) => /\.tsx?$/.test(file) && !file.includes("node_modules"));
const scanner = new Scanner({ sources: files.map((file) => ({ base: path.dirname(path.resolve(file)), pattern: path.basename(file), negated: false })) });
const css = path.join(here, "player.css");
const compiler = await compile(readFileSync(css, "utf8"), { base: here, from: css, onDependency() {} });
await build({
  stdin: { contents: optimize(compiler.build(scanner.scan())).code, resolveDir: here, loader: "css" },
  outfile: path.join(dist, "player.css"),
  bundle: true,
  minify: true,
  target,
  loader: { ".woff2": "dataurl" },
  legalComments: "none",
  logLevel: "warning",
});
if (process.argv.includes("--sizes")) {
  const biggest = Object.entries(Object.values(metafile.outputs)[0].inputs).sort((a, b) => b[1].bytesInOutput - a[1].bytesInOutput);
  for (const [file, { bytesInOutput }] of biggest.slice(0, 25)) console.log(`${(bytesInOutput / 1024).toFixed(0).padStart(6)} KB  ${file}`);
}
