import path from "node:path";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  // Rohstand aus data/raw mitliefern: Fallback, falls der WFS nicht erreichbar ist
  outputFileTracingIncludes: {
    "/**": ["./data/raw/**"],
  },
  // Projektordner ausdrücklich festlegen (sonst irritiert eine package-lock.json weiter oben im Dateisystem)
  outputFileTracingRoot: path.join(__dirname),
  turbopack: {
    root: path.join(__dirname),
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
