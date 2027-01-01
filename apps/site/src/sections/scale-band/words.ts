import type { Words } from "../../shared/language/language.ts";

export const WORDS = {
  name: { en: "Sections", zh: "页面章节" },
  /** The sections with a number, in the order of the page, each by its place in an address. */
  sections: [
    { id: "motion", name: { en: "Motion", zh: "运动" } },
    { id: "ai", name: { en: "Your AI", zh: "AI" } },
    { id: "look", name: { en: "Looks", zh: "外观" } },
    { id: "compare", name: { en: "Compare", zh: "比较" } },
    { id: "share", name: { en: "Share", zh: "分享" } },
    { id: "facts", name: { en: "How you work", zh: "工作方式" } },
    { id: "download", name: { en: "Download", zh: "下载" } },
  ],
} satisfies Words;
