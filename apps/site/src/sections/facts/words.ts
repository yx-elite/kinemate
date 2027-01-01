import type { Words } from "../../shared/language/language.ts";

export const WORDS = {
  title: { en: "Fits how you work.", zh: "契合你的工作方式。" },
  offline: {
    title: { en: "Works offline", zh: "离线可用" },
    says: { en: "Open, play and edit with no internet.", zh: "没有网络，也能打开、播放和编辑。" },
    internet: { en: "Internet", zh: "网络" },
    playhead: { en: "Playhead", zh: "播放头" },
  },
  files: {
    title: { en: "Any design program", zh: "支持任意设计软件" },
    says: { en: "If it exports STEP, it works.", zh: "能导出 STEP 文件即可。" },
    list: { en: "STEP files", zh: "STEP 文件" },
    /** The files of three machines, and the clay machine that stands for each. */
    all: [
      { machine: "cell", name: "cell.step", about: { en: "cell.step, the robot", zh: "cell.step，机器人" } },
      { machine: "table", name: "table.step", about: { en: "table.step, the rotary table", zh: "table.step，转台" } },
      { machine: "amr", name: "amr.step", about: { en: "amr.step, the mobile robot", zh: "amr.step，移动机器人" } },
    ],
  },
  team: {
    title: { en: "Your team on one drive", zh: "团队共用一个文件夹" },
    says: { en: "One person builds, the others watch.", zh: "一人编辑，其他人同时查看。" },
    list: { en: "Who builds", zh: "谁在编辑" },
    person: { en: "Person {n}", zh: "人员 {n}" },
    builds: { en: "Building", zh: "编辑中" },
    views: { en: "Viewing", zh: "查看中" },
  },
  languages: {
    title: { en: "English and Chinese", zh: "中文和英文界面" },
    says: { en: "Switch any time.", zh: "随时切换。" },
    list: { en: "Language", zh: "语言" },
  },
} satisfies Words;
/** Three pages of the app, in its own words. Both languages show here, one at a time. */
export const PAGES = [
  { en: "Motion", zh: "运动" },
  { en: "Model", zh: "模型" },
  { en: "Look", zh: "外观" },
];
