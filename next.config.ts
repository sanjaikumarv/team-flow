import type { NextConfig } from "next";
import path from "node:path";

const nextConfig: NextConfig = {
  experimental: {
    agentFeedback: true,
  },
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    root: path.resolve(__dirname),
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  webpack: (config) => {
    for (const rule of config.module.rules) {
      if (rule && Array.isArray(rule.oneOf)) {
        for (const one of rule.oneOf) {
          if (
            one &&
            one.test &&
            one.test.toString().includes("css") &&
            Array.isArray(one.use)
          ) {
            const hasCssLoader = one.use.some(
              (u: unknown) =>
                typeof u === "object" &&
                u !== null &&
                "loader" in u &&
                typeof (u as { loader?: string }).loader === "string" &&
                (u as { loader: string }).loader.includes("css-loader")
            );
            if (hasCssLoader) {
              one.use.push({
                loader: require.resolve("@tailwindcss/turbopack"),
              });
            }
          }
        }
      }
    }
    return config;
  },
};

export default nextConfig;
