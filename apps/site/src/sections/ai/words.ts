import type { ProviderId } from "@/components/provider/providers";
import type { Text, Words } from "../../shared/language/language.ts";

export const WORDS = {
  title: { en: "Works with the AI you have.", zh: "使用你已有的 AI。" },
  text: { en: "Use your own plan or an API key.", zh: "使用你自己的套餐或 API 密钥。" },
  keys: { en: "The AI programs", zh: "AI 程序" },
  more: { en: "More to come", zh: "更多即将推出" },
  moreLine: { en: "More to come.", zh: "更多即将推出。" },
  /** The name of a program before how it signs in. */
  named: { en: "{name}.", zh: "{name}：" },
  /** What stands between the two. */
  gap: { en: " ", zh: "" },
} satisfies Words;
/** How each one signs in, as in docs/ai-provider.md. */
export const SIGN_IN: Record<ProviderId, Text> = {
  "claude-code": { en: "With your Claude plan or an API key.", zh: "使用 Claude 套餐或 API 密钥。" },
  codex: { en: "With your ChatGPT plan or an API key.", zh: "使用 ChatGPT 套餐或 API 密钥。" },
  antigravity: { en: "With your Antigravity plan or an API key.", zh: "使用 Antigravity 套餐或 API 密钥。" },
  "gemini-cli": { en: "With your Google sign-in or an API key.", zh: "使用 Google 登录或 API 密钥。" },
  opencode: { en: "With the keys set up in it.", zh: "使用其中已设置的密钥。" },
};
