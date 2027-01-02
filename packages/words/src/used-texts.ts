export type Texts = { readonly [key: string]: string | Texts };

/** The end of a text's name that says which form of a count it is, such as "_one". */
export const FORM = /_(zero|one|two|few|many|other)$/;
/** The key `t` takes: the forms of a count, `parts_one` and `parts_other`, are one key. */
export const keyOf = (key: string) => key.replace(FORM, "");

/** What `code` asks for: whole names, groups it picks from, and keys with a blank further up, as their names with "" for a blank. */
type Asked = { code: string; whole: ReadonlySet<string>; groups: ReadonlySet<string>; blanks: readonly string[][] };
let asked: Asked = { code: "", whole: new Set(), groups: new Set(), blanks: [] };
/** Looked for once in each `code`, which is long. */
function askedIn(code: string): Asked {
  if (asked.code === code) return asked;
  const all = (pattern: RegExp) => Array.from(code.matchAll(pattern), ([, key]) => key!);
  const blanks = [...new Set(all(/`(\w+(?:\.(?:\w+|\$\{[^}]*\}))+)`/g))].filter((key) => key.includes("$"));
  asked = { code, whole: new Set(all(/"([\w.-]+)"/g)), groups: new Set(all(/`([\w.-]+)\.(?=\$\{)/g)), blanks: blanks.map((key) => key.replace(/\$\{[^}]*\}/g, "").split(".")) };
  return asked;
}
/** Whether `code` asks for a key: by its whole name, or as one of a group that it picks from, t(`speech.quality.${quality}`), with the blank at the end or further up. */
export const asksFor = (code: string, key: string) => {
  const { whole, groups, blanks } = askedIn(code);
  const names = key.split(".");
  if (whole.has(key) || groups.has(names.slice(0, -1).join("."))) return true;
  return blanks.some((one) => one.length === names.length && one.every((name, k) => name === names[k] || (name === "" && k > 0)));
};

/** The part of `texts` that `code` asks for. */
export function usedTexts(texts: Texts, code: string, at = ""): Texts {
  const used: Record<string, string | Texts> = {};
  for (const [name, value] of Object.entries(texts)) {
    if (typeof value === "string") {
      if (asksFor(code, keyOf(at + name))) used[name] = value;
    } else {
      const inside = usedTexts(value, code, `${at}${name}.`);
      if (Object.keys(inside).length > 0) used[name] = inside;
    }
  }
  return used;
}
