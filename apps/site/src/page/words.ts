import { WORDS as HERO } from "../sections/hero/words.ts";
import type { Words } from "../shared/language/language.ts";

export const WORDS = {
  skip: { en: "Skip to the text", zh: "跳到正文" },
  /** What the picture of a shared link shows. */
  picture: { en: "Kinemate: your STEP file, moving", zh: "Kinemate：STEP 文件，动起来" },
} satisfies Words;

/** What search engines and shared links say about the pages with something to read. */
export const HOME = {
  title: WORDS.picture,
  about: HERO.text,
} satisfies Words;
export const LIBRARY = {
  title: { en: "Library: three machines as STEP files, free to use | Kinemate", zh: "资源库：三台设备的 STEP 文件，免费使用 | Kinemate" },
  about: {
    en: "Three whole machines as STEP files, free to use under CC BY 4.0: a palletizing cell, a rotary assembly machine and a telescopic AMR.",
    zh: "三台完整设备的 STEP 文件，按 CC BY 4.0 免费使用：码垛单元、转台式装配设备和伸缩式 AMR。",
  },
} satisfies Words;
