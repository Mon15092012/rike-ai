import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  experimental: {
    // Avoid crashing the static-paths child process on Windows. The worker
    // stays in-process as a Node worker thread instead.
    workerThreads: true,
  },
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    // Keep the workspace root at this project even when a parent folder has a lockfile.
    root: process.cwd(),
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
