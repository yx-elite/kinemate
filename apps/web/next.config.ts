import path from "node:path";
import type { NextConfig } from "next";

// The desktop app builds a standalone folder: the helper and only the files it needs, no pnpm.
const desktop = process.env.KINEMATE_DESKTOP === "1";

const nextConfig: NextConfig = {
  ...(desktop && { output: "standalone", outputFileTracingRoot: path.join(import.meta.dirname, "..", "..") }),
  experimental: {
    agentFeedback: true,
  },
  reactCompiler: true,
  // They load native code and start programs, so Node loads them as they are, unbundled.
  serverExternalPackages: ["@anthropic-ai/claude-agent-sdk", "@napi-rs/keyring", "transcribe-cpp"],
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
