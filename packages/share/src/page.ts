import { createHash } from "node:crypto";
import { promisify } from "node:util";
import { gzip } from "node:zlib";
import type { Playback } from "@kinemate/schema";
import { inEveryLanguage, say } from "@kinemate/words";

/** The player as `apps/web/share-player` built it: its program, its styles, and the photo of the room that lights the machine, when it has one. */
export type Player = { script: string; style: string; room?: string };

/** Text that stands inside a page as itself, also a name such as "<b>". */
const asText = (text: string) => text.replace(/[&<>"']/g, (sign) => `&#${sign.charCodeAt(0)};`);
/** JSON that can stand inside a script tag: nothing in it can close the tag. */
const asJson = (value: unknown) => JSON.stringify(value).replaceAll("<", "\\u003c");
/** How a page's security policy names one script or style it allows: by its SHA-256. */
const allowed = (code: string) => `'sha256-${createHash("sha256").update(code).digest("base64")}'`;

/**
 * What the page may do: run the player's own program and nothing else, and load nothing from
 * anywhere. So whoever opens it can trust that it sends nothing either. "wasm-unsafe-eval" is for
 * the program inside the player that unpacks the model.
 */
const policy = ({ script, style }: Player) =>
  ["default-src 'none'", `script-src ${allowed(script)} 'wasm-unsafe-eval'`, `style-src ${allowed(style)}`, "img-src data: blob:", "font-src data:", "connect-src data: blob:", "base-uri 'none'", "form-action 'none'"].join("; ");

/** How many bytes of the packed model stand in one piece of the page. Three bytes make four letters, so it is a multiple of three. */
const PIECE = 3 << 16;

/**
 * The whole shared file, piece by piece: one HTML page that holds the player, the machine's playback
 * and its `model`, made by `modelForSharing`, and plays with no internet. The model is packed with
 * gzip, which browsers unpack themselves. The page is in English until the player finds its reader's language.
 */
export async function* writePage({ playback, model, player }: { playback: Playback; model: Uint8Array; player: Player }): AsyncGenerator<string> {
  const { script, style, room } = player;
  // Nothing finds out the reader's language when the player doesn't run.
  const unplayed = inEveryLanguage(say("share.page.noProgram"))
    .map(({ language, text }) => `<p lang="${language}">${asText(text)}</p>`)
    .join("");
  // Either would end the tag early, and the rest of the player would show as text.
  if (/<\/script|<!--/i.test(script) || /<\/style/i.test(style)) throw new Error("The player holds a closing tag, so it can't stand inside a page.");
  yield `<!doctype html>
<html lang="en" data-theme="${playback.theme ?? "system"}" data-stage>
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${policy(player)}">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="generator" content="Kinemate">
<title>${asText(playback.name)}</title>
<style>${style}</style>
</head>
<body>
<div id="player"></div>
<noscript>${unplayed}</noscript>
<script type="application/json" id="playback">${asJson(playback)}</script>
${room === undefined ? "" : `<script type="text/plain" id="room">${asJson(room)}</script>\n`}<script type="text/plain" id="model">`;
  // The hardest packing takes three times as long, for a third of a percent less.
  const packed = await promisify(gzip)(model, { level: 6 });
  for (let at = 0; at < packed.length; at += PIECE) yield packed.toString("base64", at, at + PIECE);
  yield `</script>
<script>${script}</script>
</body>
</html>
`;
}

/** How many bytes `page` is, without keeping it. */
export async function sizeOf(page: AsyncIterable<string>): Promise<number> {
  let bytes = 0;
  for await (const piece of page) bytes += Buffer.byteLength(piece);
  return bytes;
}
