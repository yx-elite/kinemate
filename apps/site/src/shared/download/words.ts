import type { Words } from "../language/language.ts";

export const WORDS = {
  download: { en: "Download", zh: "下载" },
  /** Goes on from "Download", where there is room. */
  forThis: { en: " for {name}", zh: " {name} 版" },
  alsoFor: { en: "Also for {name}", zh: "也有 {name} 版" },
  mac: { en: "Mac with an Apple chip, M1 or newer", zh: "配备 Apple 芯片的 Mac，M1 或更新" },
  windows: { en: "Windows, 64-bit (x64)", zh: "Windows，64 位（x64）" },
  star: { en: "Star on GitHub", zh: "在 GitHub 上加星标" },
  view: { en: "View on GitHub", zh: "在 GitHub 上查看" },
} satisfies Words;
