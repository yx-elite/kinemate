import type { In, Words } from "../../shared/language/language.ts";

export const WORDS = {
  name: { en: "From a STEP file to a machine that moves", zh: "从 STEP 文件到动起来的设备" },
  /** The three steps, each with what its picture shows. */
  steps: [
    {
      title: { en: "AI finds what moves.", zh: "AI 找出运动部件。" },
      text: {
        en: "Kinora, the AI in Kinemate, looks at the STEP file and finds the motions.",
        zh: "Kinemate 的 AI 助手 Kinora 在 STEP 文件中找出运动。",
      },
      picture: { en: "The rotary machine in grey, with each moving part in a colour of its own", zh: "灰色的转台式装配设备，每个运动部件各有一种颜色" },
    },
    {
      title: { en: "You approve it.", zh: "由你批准。" },
      text: { en: "Check each motion on the machine. Nothing moves until you say yes.", zh: "在设备上逐个检查运动。未经你批准，什么都不会动。" },
      picture: {
        en: "The same machine: the approved parts have their own material, the others still wait in their colours",
        zh: "同一台设备：已批准的零件显示自身的材质，其他零件仍带着标记颜色",
      },
    },
    {
      title: { en: "Change a step, the rest follows.", zh: "改一个步骤，\u200B其余自动跟上。" },
      text: { en: "All that waits for it moves back, and the cycle time counts along.", zh: "等待它的步骤随之后移，循环时间同步更新。" },
      picture: {
        en: "The rotary machine with its guard off, running: a round table with eight stations, grippers and a small press",
        zh: "拆下防护罩的转台式装配设备正在运行：八工位转台、夹爪和一台小型压机",
      },
    },
  ],
  time: { en: "Cycle time", zh: "循环时间" },
  /** The rows of the timeline, by their id in cycle.ts, and what each does. */
  rows: {
    load: { en: "1 Load body", zh: "1 装入阀体" },
    bush: { en: "2 Place bush", zh: "2 放置衬套" },
    press: { en: "3 Press bush", zh: "3 压入衬套" },
    cap: { en: "4 Place cap", zh: "4 放置端盖" },
    tool: { en: "5 Tool slide", zh: "5 工具滑台" },
    screws: { en: "5 Screws", zh: "5 螺钉" },
    unload: { en: "7 Unload", zh: "7 下料" },
    table: { en: "Table", zh: "转台" },
  },
  does: { slide: { en: "Slides {far}", zh: "滑动 {far}" }, turn: { en: "Turns {far}", zh: "转动 {far}" } },
  /** The bar that somebody can make longer. */
  bar: { en: "How long the screws take, in seconds", zh: "拧螺钉的时长，以秒为单位" },
} satisfies Words;

export const LATER = {
  looking: { en: "Looking at 4,215 parts…", zh: "正在查看 4,215 个零件…" },
  foundOne: { en: "1 main motion found", zh: "找到 1 个主要运动" },
  found: { en: "{many} main motions found", zh: "找到 {many} 个主要运动" },
  approved: { en: "{many} of {all} approved", zh: "已批准 {many} / {all}" },
  hourly: { en: "{cycles} cycles per hour, without stops", zh: "每小时 {cycles} 个循环，不计停机" },
  barNow: { en: "{step} seconds. The cycle takes {cycle} seconds", zh: "{step} 秒。循环时间为 {cycle} 秒" },
  // What stands under the timeline.
  drag: { en: "Drag the end of the bar “5 Screws”.", zh: "拖动“5 螺钉”步骤的右端。" },
  opening: { en: "Opening 3D…", zh: "正在打开 3D…" },
  live: { en: "This is the live machine, with your time.", zh: "这是实时的 3D 设备，按你设定的时间运行。" },
  no3d: { en: "The times are right. The machine follows only on a computer with fast 3D.", zh: "时间准确。只有在 3D 性能足够的电脑上，设备才会跟着变化。" },
  slow3d: { en: "3D is too slow here. The times are right.", zh: "3D 在这里太慢。时间准确。" },
  failed3d: { en: "3D doesn’t work here. The times are right.", zh: "3D 在这里无法运行。时间准确。" },
} satisfies Words;
export type Later = In<typeof LATER>;
