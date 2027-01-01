import type { Words } from "./language.ts";

export const WORDS = {
  name: { en: "Language", zh: "语言" },
  /** Stands on a page of another language. */
  offer: { en: "View in English", zh: "查看中文版" },
  close: { en: "Close", zh: "关闭" },
} satisfies Words;
