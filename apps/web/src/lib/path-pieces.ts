/** As much of a path's start as always shows: "C:\Users\", "/Users/an". */
const START = 9;
/** A middle this short takes no less room as "…". */
const SHORT = 3;

/**
 * A folder's path in three pieces, to show it on one line: how it starts, the middle that can go when there is no room, and the
 * folder itself, the last of the path. Together they are the whole path.
 */
export function pathPieces(path: string): { start: string; middle: string; end: string } {
  // The separator before the last folder. One at the very end, as of a drive, comes before none.
  const last = Math.max(0, path.replace(/[\\/]+$/, "").search(/[\\/][^\\/]*$/));
  // Never inside a sign of several characters, such as an emoji.
  const cut = [...new Intl.Segmenter().segment(path)].findLast(({ index }) => index <= START)?.index ?? 0;
  const from = last - cut < SHORT ? last : cut;
  return { start: path.slice(0, from), middle: path.slice(from, last), end: path.slice(last) };
}
