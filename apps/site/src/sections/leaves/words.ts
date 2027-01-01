import type { Words } from "../../shared/language/language.ts";
import { LEAVES } from "../../shared/navigation.ts";

/** Each line is checked against docs/ai-runs.md, docs/voice.md, docs/samples.md and docs/desktop.md. */
export const WORDS = {
  title: LEAVES.words,
  close: { en: "Close", zh: "关闭" },
  stays: { en: "Your STEP file stays here", zh: "STEP 文件留在这台电脑上" },
  ai: { en: "Your AI gets your words, part list and motion", zh: "你的 AI 会收到你的文字、零件列表和运动" },
  voice: { en: "Cloud voice, if set up, gets audio and some names", zh: "设置了云端语音时，它会收到录音和部分名称" },
  updates: { en: "Updates, samples and voice models come in", zh: "更新、示例和语音模型会下载到这台电脑" },
} satisfies Words;
