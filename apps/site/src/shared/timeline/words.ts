import type { In, Words } from "../language/language.ts";

const PLAY = { en: "Play", zh: "播放" },
  MOMENT = { en: "{time} seconds", zh: "{time} 秒" };
export const WORDS = {
  play: PLAY,
  toStart: { en: "To the start", zh: "回到开头" },
  cycle: { en: "Cycle", zh: "循环" },
  ruler: { en: "Time in the cycle", zh: "循环中的时间" },
  moment: MOMENT,
  show: { en: "Show {name} on the machine", zh: "在设备上突出显示“{name}”" },
} satisfies Words;

export const LATER = { play: PLAY, pause: { en: "Pause", zh: "暂停" }, moment: MOMENT } satisfies Words;
export type Later = In<typeof LATER>;
