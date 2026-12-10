/** How much of a STEP file's start is kept to read its header. Real headers are a few hundred bytes. */
export const HEADER_BYTES = 64 * 1024;

/**
 * The design program a STEP file says it came from, such as "Autodesk Inventor 2025": the sixth
 * value of FILE_NAME in its header. Undefined when the header has none, or isn't all in `start`.
 */
export function stepProgram(start: string): string | undefined {
  const header = start.slice(0, start.search(/\bENDSEC\s*;/) + 1 || undefined).replace(/\/\*[\s\S]*?\*\//g, "");
  const opened = /\bFILE_NAME\s*\(/.exec(header);
  if (!opened) return undefined;
  const program = values(header, opened.index + opened[0].length)[5]?.trim();
  return program || undefined;
}

/** The top-level values of a STEP list that starts at `from`, just after its "(". Text values come without their quotes. */
function values(text: string, from: number): string[] {
  const found: string[] = [];
  let value = "";
  let depth = 0;
  for (let at = from; at < text.length; at++) {
    const letter = text[at]!;
    if (letter === "'") {
      // A quote inside a text is written twice.
      for (at++; at < text.length && (text[at] !== "'" || text[++at] === "'"); at++) value += text[at];
      at--;
    } else if (letter === "(") depth++;
    else if (letter === ")" && depth-- === 0) return [...found, value];
    else if (letter === "," && depth === 0) {
      found.push(value);
      value = "";
    }
  }
  return found;
}
