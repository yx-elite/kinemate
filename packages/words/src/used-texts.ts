export type Texts = { readonly [key: string]: string | Texts };

/** The end of a text's name that says which form of a count it is, such as "_one". */
export const FORM = /_(zero|one|two|few|many|other)$/;
/** The key `t` takes: the forms of a count, `parts_one` and `parts_other`, are one key. */
export const keyOf = (key: string) => key.replace(FORM, "");

/** Whether `code` asks for a key: by its whole name, or as one of a group that it picks from, t(`speech.quality.${quality}`). */
export const asksFor = (code: string, key: string) => code.includes(`"${key}"`) || code.includes(`\`${key.slice(0, key.lastIndexOf(".") + 1)}\${`);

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
