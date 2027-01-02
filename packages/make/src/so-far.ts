/**
 * What is finished already of a JSON object that is still being written: its own values, and the whole entries of its lists. An entry that
 * is only half there is left out. Null when nothing is finished yet.
 */
export function readSoFar(text: string): { value: Record<string, unknown>; /** How much of the text it took: more means that something new is finished. */ upTo: number } | null {
  const open: string[] = [];
  let [inText, escaped] = [false, false];
  let cut = 0;
  let closers = "";
  const finished = (at: number) => {
    cut = at;
    closers = [...open].reverse().join("");
  };
  for (let at = 0; at < text.length; at++) {
    const letter = text[at]!;
    if (inText) {
      if (escaped) escaped = false;
      else if (letter === "\\") escaped = true;
      else if (letter === '"') inText = false;
    } else if (letter === '"') inText = true;
    else if (letter === "{" || letter === "[") open.push(letter === "{" ? "}" : "]");
    else if (letter === "}" || letter === "]") {
      open.pop();
      if (open.length === 1 || (open.length === 2 && open[1] === "]")) finished(at + 1);
    } else if (letter === "," && open.length === 1) finished(at);
  }
  if (cut === 0) return null;
  try {
    return { value: JSON.parse(text.slice(0, cut) + closers) as Record<string, unknown>, upTo: cut };
  } catch {
    return null;
  }
}
