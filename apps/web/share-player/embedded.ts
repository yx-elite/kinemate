import { Playback } from "@kinemate/schema";

/** The text of the script tag `id`, which `@kinemate/share` wrote into this page. */
const textOf = (id: string) => document.getElementById(id)?.textContent ?? "";

/** The machine in this page, or null when a newer Kinemate made the file and this player can't show it right. */
export function embeddedPlayback(): Playback | null {
  const found = Playback.safeParse(JSON.parse(textOf("playback")));
  return found.success ? found.data : null;
}

/** An address for the 3D model in this page, unpacked. The browser unpacks it itself, so nothing is fetched. */
export async function embeddedModel(): Promise<string> {
  const text = atob(textOf("model"));
  // A plain loop: for a big machine, `Uint8Array.from` with a function holds the page still for a third of a second.
  const packed = new Uint8Array(text.length);
  for (let at = 0; at < text.length; at++) packed[at] = text.charCodeAt(at);
  const unpacked = new Blob([packed]).stream().pipeThrough(new DecompressionStream("gzip"));
  return URL.createObjectURL(new Blob([await new Response(unpacked).arrayBuffer()], { type: "model/gltf-binary" }));
}
