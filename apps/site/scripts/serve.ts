// Serves the finished site from `out/`, as a plain file host does: pnpm --filter site start. Only this computer can open it.
import { createReadStream, existsSync, statSync } from "node:fs";
import { createServer } from "node:http";
import path from "node:path";

const OUT = path.join(import.meta.dirname, "..", "out"),
  PORT = Number(process.env.PORT ?? 3550);
const KINDS: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json",
  ".txt": "text/plain; charset=utf-8",
  ".xml": "application/xml",
  ".svg": "image/svg+xml",
  ".avif": "image/avif",
  ".webp": "image/webp",
  ".jpg": "image/jpeg",
  ".woff2": "font/woff2",
  ".mp4": "video/mp4",
  ".glb": "model/gltf-binary",
};

function fileFor(address: string) {
  const file = path.join(OUT, decodeURIComponent(new URL(address, "http://site").pathname));
  if (file !== OUT && !file.startsWith(OUT + path.sep)) return;
  return [file, path.join(file, "index.html")].find((one) => existsSync(one) && statSync(one).isFile());
}

if (!existsSync(OUT)) throw new Error("There is no finished site yet. Run `pnpm --filter site build` first.");
createServer((request, answer) => {
  const found = fileFor(request.url ?? "/"),
    file = found ?? path.join(OUT, "404.html"),
    { size } = statSync(file),
    // A browser asks for a film in pieces.
    [, from, to] = (found && /^bytes=(\d+)-(\d*)$/.exec(request.headers.range ?? "")) || [],
    start = Number(from ?? 0),
    end = Math.min(to ? Number(to) : size - 1, size - 1);
  if (start > end) return answer.writeHead(416, { "Content-Range": `bytes */${size}` }).end();
  answer.writeHead(!found ? 404 : from ? 206 : 200, {
    "Content-Type": KINDS[path.extname(file)] ?? "application/octet-stream",
    "Content-Length": end - start + 1,
    "Accept-Ranges": "bytes",
    "Cache-Control": "no-cache",
    ...(from && { "Content-Range": `bytes ${start}-${end}/${size}` }),
  });
  if (request.method === "HEAD") return answer.end();
  createReadStream(file, { start, end })
    .on("error", () => answer.destroy())
    .pipe(answer);
}).listen(PORT, "127.0.0.1", () => console.log(`http://127.0.0.1:${PORT}/`));
