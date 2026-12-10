import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Cache Components is intentionally OFF: nearly every page is per-user,
  // per-tenant (RLS) data, so we render at request time and never cache
  // tenant data across users. Revisit only for public pages (e.g. /join).
  experimental: {
    // Member-database and roster spreadsheets (max 10 MB, see lib/spreadsheet).
    serverActions: { bodySizeLimit: "11mb" },
  },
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
