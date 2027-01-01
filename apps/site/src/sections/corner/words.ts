import type { In, Words } from "../../shared/language/language.ts";

export const LATER = {
  scroll: { en: "Scroll", zh: "滚动" },
  next: { en: "Scroll to the next section", zh: "滚动到下一部分" },
  top: { en: "Back to top", zh: "回到顶部" },
} satisfies Words;
export type Later = In<typeof LATER>;
