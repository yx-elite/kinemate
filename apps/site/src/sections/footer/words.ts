import type { Words } from "../../shared/language/language.ts";

export const WORDS = {
  text: { en: "From a STEP file to a machine that moves.", zh: "从 STEP 文件到动起来的设备。" },
  ways: { en: "More", zh: "更多" },
  open: {
    en: "Kinemate {version} is open source under Apache 2.0. The machines on this page belong to Kinemate and are free to use under {licence}.",
    zh: "Kinemate {version} 是采用 Apache 2.0 许可证的开源软件。本页的设备归 Kinemate 所有，可按 {licence} 免费使用。",
  },
  place: { en: "Kinemate on {name}", zh: "{name} 上的 Kinemate" },
} satisfies Words;
