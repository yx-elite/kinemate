import path from "node:path";
import type { NextConfig } from "next";

// The desktop app builds a standalone folder: the helper and only the files it needs, no pnpm.
const desktop = process.env.KINEMATE_DESKTOP === "1";

const nextConfig: NextConfig = {
  ...(desktop && { output: "standalone", outputFileTracingRoot: path.join(import.meta.dirname, "..", "..") }),
  experimental: {
    agentFeedback: true,
    // The desktop app never writes into itself: a new file there breaks its signature on a Mac. Next.js
    // would keep answers such as /icon.svg beside its own files. Now it keeps them in memory only.
    ...(desktop && { isrFlushToDisk: false }),
  },
  reactCompiler: true,
  // Another website can't show the app inside its own page and catch your clicks. The Share window
  // shows the customer's page in a frame, so the app itself may. Older browsers know only the second one.
  headers: () => [
    {
      source: "/:path*",
      headers: [
        { key: "Content-Security-Policy", value: "frame-ancestors 'self'" },
        { key: "X-Frame-Options", value: "SAMEORIGIN" },
      ],
    },
  ],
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
