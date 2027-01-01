import type { In, Words } from "../../shared/language/language.ts";

/** What a screen reader says for the place of the line. */
const SHARE = { en: "{share}% revision 02", zh: "修订版 02 占 {share}%" };
// The numbers are those of the rotary assembly machine: its two revisions, as the app compared them.
export const WORDS = {
  title: { en: "See what the new revision changed.", zh: "新修订版，\u200B改动一目了然。" },
  text: {
    en: "Import the new STEP file and compare it with the old one in 3D. Your motion is kept for every part that is still there.",
    zh: "导入新的 STEP 文件，在 3D 中与旧文件比较。仍然存在的零件会保留已有的运动。",
  },
  count: [
    { is: "new", many: "432", words: { en: "added", zh: "个新增" } },
    { is: "changed", many: "575", words: { en: "changed", zh: "个已更改" } },
    { is: "gone", many: "155", words: { en: "removed", zh: "个已移除" } },
    { is: "same", many: "3,208", words: { en: "the same", zh: "个未更改" } },
  ],
  old: { en: "Rev 02", zh: "修订版 02" },
  new: { en: "Rev 03", zh: "修订版 03" },
  line: { en: "The line between revision 02 and revision 03", zh: "修订版 02 和修订版 03 之间的分界线" },
  share: SHARE,
  picture: {
    en: "Two revisions of the rotary machine compared: the machine is plain grey, new panels round its base are green, the changed machine base is amber",
    zh: "转台式装配设备两个修订版的比较：设备为灰色，机座四周新增的面板为绿色，更改过的机座为琥珀色",
  },
} satisfies Words;

export const LATER = { share: SHARE } satisfies Words;
export type Later = In<typeof LATER>;
