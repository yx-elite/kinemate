// Where the site leads: the three groups of the menu, which the foot and the Library page show too. What isn't there yet is marked `soon`, and its
// page says what will be there.
import { CC_BY, docOf, DOWNLOADS, FILM, issueOf, LIBRARY_REPO, REPO } from "../site.ts";
import { type In, inSite, type Text } from "./language/language.ts";
import { SOON } from "./soon.tsx";

type WayIn = { words: Text; href: string | Text; soon?: Text };
/** A way with a picture beside it (sections/menu/picture.tsx). */
type CardIn = WayIn & { says: Text; picture: string };
type GroupIn = { id: string; words: Text; big: CardIn; cards: CardIn[]; links: WayIn[] };
/** The same in the language of a page. */
export type Way = In<WayIn>;
export type Card = In<CardIn>;
export type Group = In<GroupIn>;

const DOWNLOAD: WayIn = { words: { en: "Download", zh: "下载" }, href: inSite("/#download") };
export const SUGGEST: WayIn = { words: { en: "Suggest a machine", zh: "提议新设备" }, href: issueOf("feature_request") };
export const LEAVES: WayIn = { words: { en: "What leaves your computer", zh: "哪些内容会离开你的电脑" }, href: inSite("/#leaves") };

const PRODUCT: GroupIn = {
  id: "product",
  words: { en: "Product", zh: "产品" },
  big: {
    words: { en: "Motion", zh: "运动" },
    says: { en: "AI finds what moves. You check it.", zh: "AI 找出运动部件，由你检查" },
    href: inSite("/#motion"),
    picture: "motion",
  },
  cards: [
    { words: { en: "Looks", zh: "外观" }, says: { en: "Four looks for one machine", zh: "一台设备，四种视觉样式" }, href: inSite("/#look"), picture: "looks" },
    { words: { en: "Compare", zh: "比较" }, says: { en: "See what a revision changed", zh: "查看修订版的更改" }, href: inSite("/#compare"), picture: "compare" },
    { words: { en: "Share", zh: "分享" }, says: { en: "One file that plays offline", zh: "一个可离线播放的文件" }, href: inSite("/#share"), picture: "share" },
  ],
  links: [
    { words: { en: "Works with your AI", zh: "使用你已有的 AI" }, href: inSite("/#ai") },
    { words: { en: "Watch the film", zh: "观看视频" }, href: FILM.web },
    DOWNLOAD,
    { words: { en: "What’s new", zh: "新功能" }, href: DOWNLOADS.all },
  ],
};
export const LIBRARY: GroupIn = {
  id: "library",
  words: { en: "Library", zh: "资源库" },
  big: {
    words: { en: "Machines", zh: "设备" },
    says: { en: "Three STEP files, free to use", zh: "三个 STEP 文件，免费使用" },
    href: inSite("/library/"),
    picture: "machines",
  },
  cards: [
    { words: { en: "Motions", zh: "运动" }, says: { en: "Machines that already run", zh: "已经可以运行的设备" }, href: inSite("/library/motions/"), picture: "motions", soon: SOON },
    { words: { en: "Drawings", zh: "图纸" }, says: { en: "DWG and PDF", zh: "DWG 和 PDF" }, href: inSite("/library/drawings/"), picture: "drawings", soon: SOON },
    { words: { en: "Materials", zh: "材质" }, says: { en: "Metals, paints and plastics", zh: "金属、喷漆和塑料" }, href: inSite("/library/materials/"), picture: "materials", soon: SOON },
  ],
  links: [{ words: { en: "Licence (CC BY 4.0)", zh: "许可协议（CC BY 4.0）" }, href: CC_BY }, { words: { en: "On GitHub", zh: "GitHub 页面" }, href: LIBRARY_REPO }, SUGGEST],
};
const PROJECT: WayIn[] = [
    { words: { en: "Report a problem", zh: "报告问题" }, href: issueOf("bug_report") },
    { words: { en: "Source code", zh: "源代码" }, href: REPO },
    { words: { en: "Licence", zh: "许可证" }, href: `${REPO}/blob/main/LICENSE` },
  ],
  RESOURCES: GroupIn = {
    id: "resources",
    words: { en: "Resources", zh: "帮助" },
    big: {
      words: { en: "Guides", zh: "指南" },
      says: { en: "From your first STEP file to a film", zh: "从第一个 STEP 文件到视频" },
      href: inSite("/docs/"),
      picture: "guides",
      soon: SOON,
    },
    cards: [
      { words: { en: "Connect an AI", zh: "连接 AI" }, says: { en: "Your plan or an API key", zh: "使用套餐或 API 密钥" }, href: docOf("ai-provider"), picture: "ai" },
      { words: { en: "How Kinora works", zh: "Kinora 的工作方式" }, says: { en: "It proposes, you approve", zh: "它提方案，你来批准" }, href: docOf("kinora-in-the-loop"), picture: "talk" },
      { words: { en: "File formats", zh: "文件格式" }, says: { en: "All made from one STEP file", zh: "都由一个 STEP 文件生成" }, href: docOf("formats"), picture: "file" },
    ],
    links: [LEAVES, ...PROJECT],
  };
export const MENU = [PRODUCT, LIBRARY, RESOURCES];

/** The same ways as columns of the page's foot. */
export const COLUMNS: { title: Text; ways: WayIn[] }[] = [
  { title: PRODUCT.words, ways: [PRODUCT.big, ...PRODUCT.cards, ...PRODUCT.links.filter((way) => way !== DOWNLOAD)] },
  { title: LIBRARY.words, ways: [LIBRARY.big, ...LIBRARY.cards, SUGGEST] },
  { title: RESOURCES.words, ways: [RESOURCES.big, ...RESOURCES.cards, LEAVES] },
  {
    title: DOWNLOAD.words,
    ways: [
      { words: { en: "Mac, Apple chip", zh: "Mac，Apple 芯片" }, href: DOWNLOADS.mac },
      { words: { en: "Windows, 64-bit", zh: "Windows，64 位" }, href: DOWNLOADS.windows },
      { words: { en: "All versions", zh: "所有版本" }, href: DOWNLOADS.all },
    ],
  },
  { title: { en: "Project", zh: "项目" }, ways: PROJECT },
];
