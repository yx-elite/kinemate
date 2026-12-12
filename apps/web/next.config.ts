import type { NextConfig } from "next";

const nextConfig: NextConfig = {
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
