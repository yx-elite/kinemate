import type { Words } from "../../shared/language/language.ts";

export const WORDS = {
  name: { en: "Four looks for one machine", zh: "一台设备，四种视觉样式" },
  /** The same as a title, on a phone. */
  title: { en: "Four looks for one machine.", zh: "一台设备，\u200B四种视觉样式。" },
  looks: [
    {
      id: "shaded",
      title: { en: "Shaded", zh: "着色" },
      text: { en: "Clear edges and even light, for everyday work.", zh: "边线清晰，光照均匀，适合日常工作。" },
      picture: { en: "The telescopic AMR TA-600 with a loaded pallet, shaded", zh: "载有满托盘的伸缩式 AMR TA-600，着色样式" },
    },
    {
      id: "outline",
      title: { en: "Outline", zh: "轮廓" },
      text: { en: "Lines only, for a manual or a drawing.", zh: "只有线条，适合手册或图纸。" },
      picture: { en: "The same machine as a line drawing", zh: "同一台设备的线条图" },
    },
    {
      id: "realistic",
      title: { en: "Realistic", zh: "真实" },
      text: { en: "Real materials and soft shadows, while you turn it.", zh: "真实的材质，柔和的阴影，转动时同样如此。" },
      picture: { en: "The same machine with real materials", zh: "同一台设备，带真实材质" },
    },
    {
      id: "rays",
      title: { en: "Ray traced", zh: "光线追踪" },
      text: { en: "Light as in a photo, in a hall, for a picture or a film.", zh: "厂房中如照片般的光照，适合图片或视频。" },
      picture: { en: "The same machine in a warehouse, ray traced", zh: "同一台设备在仓库中，光线追踪样式" },
    },
  ],
  tabs: { en: "Look", zh: "视觉样式" },
} satisfies Words;
