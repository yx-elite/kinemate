import type { In, Words } from "../../shared/language/language.ts";
import { FILM } from "../../site.ts";

const SPOKEN = { en: "1 minute 27, with music", zh: "1 分 27 秒，有音乐" };
export const WORDS = {
  title: { en: `Kinemate in ${FILM.long}.`, zh: `${FILM.long} 了解 Kinemate。` },
  watch: { en: "Watch the film", zh: "观看视频" },
  link: { en: `Watch the film, ${SPOKEN.en}`, zh: `观看视频，${SPOKEN.zh}` },
} satisfies Words;

export const LATER = {
  player: { en: `The film, ${SPOKEN.en}`, zh: `视频，${SPOKEN.zh}` },
  close: { en: "Close", zh: "关闭" },
} satisfies Words;
export type Later = In<typeof LATER>;
