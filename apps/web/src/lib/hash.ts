/** The same number for the same text on every computer and every visit. */
export function hash(text: string) {
  let sum = 0;
  for (const char of text) sum = (Math.imul(sum, 31) + char.codePointAt(0)!) >>> 0;
  return sum;
}
