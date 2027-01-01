import type { In, Words } from "../../shared/language/language.ts";

export const WORDS = {
  /** Two lines. The last piece is the word that moves. */
  title: [
    { en: "Your STEP", zh: "STEP 文件，" },
    { en: "file, ", zh: "" },
    { en: "moving.", zh: "动起来。" },
  ],
  text: {
    en: "Kinemate turns a CAD assembly into a 3D machine that runs its cycle. AI finds what moves. You check it.",
    zh: "Kinemate 让 CAD 装配体成为能运行循环的 3D 设备。AI\u00A0找出运动部件，每一步由你检查。",
  },
  ais: { en: "Works with", zh: "支持" },
  picture: {
    en: "A silver laptop shows a palletizing cell in Kinemate, with a timeline under it. A black key with the Kinemate logo is wired to the laptop.",
    zh: "银色笔记本电脑上，Kinemate 显示一个码垛单元，下方是时间轴。旁边有一个带 Kinemate 标志的黑色按键，用线连接到电脑。",
  },
  machine: { en: "Palletizing cell", zh: "码垛单元" },
  cycle: { en: "One carton", zh: "一个纸箱" },
  turn: { en: "The palletizing cell. The arrow keys turn it.", zh: "码垛单元。用方向键转动。" },
  hint: { en: "Drag the playhead, or turn the machine", zh: "拖动播放头，或转动设备" },
  /** The same as a line of its own, on a phone. */
  hintLine: { en: "Drag the playhead, or turn the machine.", zh: "拖动播放头，或转动设备。" },
  /** The rows of the timeline, by their id in cell.json. `step` stands on a bar that has no number. */
  rows: {
    j1: { name: { en: "Robot turn", zh: "J1 转台" } },
    j2: { name: { en: "Lower arm", zh: "J2 下臂" } },
    "pick-conveyor": { name: { en: "Conveyor", zh: "输送带" }, step: { en: "To the robot", zh: "送往机器人" } },
    pusher: { name: { en: "Side pusher", zh: "侧推" } },
  },
} satisfies Words;

/** What its moving parts write later. */
export const LATER = {
  reset: { en: "Reset view", zh: "还原视图" },
  // Under the key, and what a screen reader says for it.
  press: { en: "Press the key", zh: "按下按键" },
  pressAgain: { en: "Press again to stop", zh: "再按一次停止" },
  start: { en: "The key: start the machine", zh: "按键：启动设备" },
  stop: { en: "The key: stop the machine", zh: "按键：停止设备" },
  // What the hint says of 3D.
  opening: { en: "Opening 3D…", zh: "正在打开 3D…" },
  no3d: { en: "Turning it needs a browser with 3D", zh: "转动需要支持 3D 的浏览器" },
  weak3d: { en: "3D is too slow here, so the picture stays", zh: "3D 在这里太慢，仍显示图片" },
  slow3d: { en: "3D is too slow here, so the picture is back", zh: "3D 在这里太慢，已换回图片" },
  failed3d: { en: "3D doesn’t work here, so the picture stays", zh: "3D 在这里无法运行，仍显示图片" },
} satisfies Words;
export type Later = In<typeof LATER>;
