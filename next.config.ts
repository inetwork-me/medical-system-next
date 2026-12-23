import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";
import pkg from "./package.json";

const withNextIntl = createNextIntlPlugin("./src/i18n/request.ts");

// `npm run build:pages` → static export for GitHub Pages (plain files under a base path, no server).
const staticExport = process.env.NEXT_PUBLIC_STATIC_EXPORT === "1";

const nextConfig: NextConfig = {
  // cacheComponents / partialPrefetching (create-next-app defaults) are off for now: next-intl reads the
  // request locale dynamically, and the app runs on mock data. Revisit when a real backend lands.
  // The floating dev-tools bubble sits on top of the bottom nav / RTL "More" tab; keep it off.
  devIndicators: false,
  // v15.3: Settings › Plan › About Nabdi reads the version from package.json.
  env: { NEXT_PUBLIC_APP_VERSION: pkg.version },
  turbopack: {
    // Dev in a git worktree whose node_modules is a junction to the main checkout: widen the root (TURBOPACK_ROOT=<parent dir>).
    ...(process.env.TURBOPACK_ROOT ? { root: process.env.TURBOPACK_ROOT } : {}),
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  ...(staticExport
    ? {
        output: "export" as const,
        basePath: process.env.NEXT_PUBLIC_BASE_PATH || undefined,
        // /en/patients/ → /en/patients/index.html (GitHub Pages serves a folder's index.html)
        trailingSlash: true,
        images: { unoptimized: true },
      }
    : {}),
};

export default withNextIntl(nextConfig);
