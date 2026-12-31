import type { NextConfig } from "next";

// GitHub Pages serves this repository from https://d4oudd.github.io/Reminder/
const basePath = "/Reminder";

const nextConfig: NextConfig = {
  output: "export",
  basePath,
  trailingSlash: true,
  // Next.js prefixes its own files. URLs written by hand read this value.
  env: { NEXT_PUBLIC_BASE_PATH: basePath },
};

export default nextConfig;
