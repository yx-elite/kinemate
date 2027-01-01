import type { In, Words } from "../../shared/language/language.ts";

/** The name of the shared file, and the title of its tab. */
const MACHINE = { en: "Palletizing cell", zh: "码垛单元" },
  SIZE = { en: "2.9 MB. It loads here only when you ask.", zh: "2.9 MB，点击后才会加载。" },
  FULL = { en: "Full screen", zh: "全屏" };
export const WORDS = {
  title: { en: "Send the machine as one file.", zh: "一个文件，\u200B发送整台设备。" },
  text: {
    en: "It opens in any browser, also with no internet. Your customer turns the machine and plays its cycle. Or save your tour as a video, up to 4K.",
    zh: "可在任意浏览器中打开，无需联网。客户可以转动设备，播放循环。也可以将导览保存为视频，最高 4K。",
  },
  open: { en: "Open the real file", zh: "打开实际文件" },
  size: SIZE,
  fullScreen: FULL,
  close: { en: "Close", zh: "关闭" },
  closeFile: { en: "Close the file", zh: "关闭文件" },
  machine: MACHINE,
  picture: { en: "The palletizing cell in a browser window, seen from its infeed side", zh: "浏览器窗口中的码垛单元，从进料侧看" },
  shots: [
    { en: "Pick", zh: "抓取" },
    { en: "Infeed", zh: "进料" },
    { en: "Whole cell", zh: "整个单元" },
  ],
} satisfies Words;

/** What the page says while the real file opens, and after. */
export const LATER = {
  machine: MACHINE,
  size: SIZE,
  fullScreen: FULL,
  leaveFullScreen: { en: "Leave full screen", zh: "退出全屏" },
  newTab: { en: "New tab", zh: "新标签页" },
  opening: { en: "Opening the real file…", zh: "正在打开实际文件…" },
  opened: { en: "This is the real file. Drag to turn the machine.", zh: "这就是实际文件。拖动即可转动设备。" },
  cannot: { en: "The file needs a browser with 3D.", zh: "此文件需要支持 3D 的浏览器。" },
  fileTitle: { en: "The shared file of the palletizing cell", zh: "码垛单元的分享文件" },
} satisfies Words;
export type Later = In<typeof LATER>;
