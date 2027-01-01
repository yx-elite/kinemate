import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The whole site becomes plain files in `out/`: no server, no cookies.
  output: "export",
  trailingSlash: true,
  // The moving parts are plain modules that start once. React's rehearsal in development would start them twice.
  reactStrictMode: false,
  devIndicators: false,
  experimental: {
    // Each group of pages has a layout of its own, so the page "not found" brings its own too.
    globalNotFound: true,
  },
  turbopack: {
    rules: {
      // The app's buttons are written for Tailwind, which also serves the docs later.
      "*.css": { loaders: ["@tailwindcss/turbopack"], as: "*.css" },
    },
  },
};

export default nextConfig;
