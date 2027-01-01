import type { Words } from "../../shared/language/language.ts";

export const WORDS = {
  title: { en: "Machines, free to use.", zh: "免费使用的设备。" },
  text: {
    en: "Three STEP files of whole machines. Open one in Kinemate and make it move, or use it in any CAD program.",
    zh: "三台完整设备的 STEP 文件。在 Kinemate 中打开，让它动起来，也可以在任意 CAD 软件中使用。",
  },
  facts: { parts: { en: "Parts", zh: "零件" }, size: { en: "Size", zh: "大小" }, licence: { en: "Licence", zh: "许可协议" } },
  download: { en: "Download STEP", zh: "下载 STEP" },
  downloadOf: { en: "Download STEP: {name}", zh: "下载 STEP：{name}" },
  page: { en: "On GitHub", zh: "GitHub 页面" },
  pageOf: { en: "{name} on GitHub", zh: "GitHub 上的{name}" },
  next: { en: "Still to come", zh: "即将推出" },
  terms: {
    en: "Also for your own work and for customers: say “Kinemate” and the licence, {licence}. Is a machine missing? {suggest}.",
    zh: "也可用于你自己的工作和客户项目，只需注明“Kinemate”和许可协议 {licence}。缺少某台设备？{suggest}。",
  },
} satisfies Words;
