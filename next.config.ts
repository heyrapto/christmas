import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  experimental: {
    optimizePackageImports: ["@react-three/drei"],
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async headers() {
    const cachedAssets = [
      "/Low_Poly_Tree_1_Snow_Decorated.glb",
      "/pixellabs-cute-penguin-5764.glb",
      "/pixellabs-snowman-3549.glb",
      "/nastelbom-we-wish-you-a-merry-christmas-643250.mp3",
    ];

    return cachedAssets.map((source) => ({
      source,
      headers: [
        {
          key: "Cache-Control",
          value: "public, max-age=604800, stale-while-revalidate=86400",
        },
      ],
    }));
  },
};

export default nextConfig;
