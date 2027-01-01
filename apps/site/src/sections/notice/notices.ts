// The pages that say what comes next, each until the real one is there, and the one for an address that leads nowhere.
import { inSite, type Text } from "../../shared/language/language.ts";
import { byWidth, type Widths } from "../../shared/look/picture.tsx";
import { REPO } from "../../site.ts";

export type NoticeWords = {
  /** The small words over the title. */
  chip: Text;
  title: Text;
  /** For search engines and for a link somebody shares. */
  about: Text;
  says: Text;
  picture: { name: string; widths?: Widths; width: number; height: number };
  button: { words: Text; href: string | Text };
};
const SOON = { chip: { en: "Coming soon", zh: "即将推出" }, button: { words: { en: "See the machines", zh: "查看设备" }, href: inSite("/library/") } };

export const MOTIONS: NoticeWords = {
  ...SOON,
  title: { en: "Motions", zh: "运动" },
  about: { en: "Machines that already run, ready to open in Kinemate.", zh: "已经可以运行的设备，可直接在 Kinemate 中打开。" },
  says: { en: "Machines that already run. Open one, press Play and change what you like.", zh: "已经可以运行的设备。打开一台，点击“播放”，再按需要更改。" },
  picture: { name: "motion/colours", widths: byWidth(1200, 2400), width: 2400, height: 1920 },
};
export const DRAWINGS: NoticeWords = {
  ...SOON,
  title: { en: "Drawings", zh: "图纸" },
  about: { en: "The library’s machines as drawings, DWG and PDF.", zh: "资源库设备的图纸，DWG 和 PDF 格式。" },
  says: { en: "The library’s machines as drawings, in DWG and PDF.", zh: "资源库设备的图纸，提供 DWG 和 PDF 格式。" },
  picture: { name: "look/outline", widths: byWidth(1600, 2880), width: 2880, height: 1440 },
};
export const MATERIALS: NoticeWords = {
  ...SOON,
  title: { en: "Materials", zh: "材质" },
  about: { en: "Metals, paints and plastics for your machines.", zh: "适用于你的设备的金属、喷漆和塑料。" },
  says: { en: "Metals, paints and plastics that look real on your machine.", zh: "金属、喷漆和塑料，用在设备上效果真实。" },
  picture: { name: "library/amr", width: 1280, height: 800 },
};
const GUIDE = { en: "Step by step, from your first STEP file to a film of your machine.", zh: "从第一个 STEP 文件到设备视频，一步一步说明。" };
export const GUIDES: NoticeWords = {
  ...SOON,
  title: { en: "Guides", zh: "指南" },
  about: GUIDE,
  says: GUIDE,
  picture: { name: "library/guides", widths: byWidth(1600, 2880), width: 2880, height: 1440 },
  button: { words: { en: "Read the docs on GitHub", zh: "在 GitHub 上阅读文档（英文）" }, href: `${REPO}/tree/main/docs` },
};
export const NOT_FOUND: NoticeWords = {
  chip: { en: "404", zh: "404" },
  title: { en: "Page not found", zh: "找不到页面" },
  about: { en: "There is no page at this address.", zh: "此地址没有页面。" },
  says: { en: "There is no page at this address. It may have moved.", zh: "此地址没有页面，可能已经移动。" },
  picture: { name: "library/rotary", width: 1280, height: 800 },
  button: { words: { en: "Go to the home page", zh: "前往主页" }, href: inSite("/") },
};
