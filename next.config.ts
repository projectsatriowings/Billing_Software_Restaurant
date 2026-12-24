import type { NextConfig } from "next";

/** Dish photos are served from Unsplash until the restaurant uploads its own.
 *  Keep in sync with `unsplash()` in src/lib/order.ts. */
const UNSPLASH_PARAMS = "?w=800&q=80&auto=format&fit=crop";

const nextConfig: NextConfig = {
  /* config options here */
  output: "standalone",
  cacheComponents: true,
  // the floating "N" dev badge sits on top of the bottom nav; build errors still show an overlay
  devIndicators: false,
  // Development only: let phones on the same Wi-Fi open the dev server by the computer's IP
  // (e.g. http://192.168.1.20:3000/table/5) so you can test games between real phones.
  allowedDevOrigins: ["127.0.0.1", "192.168.*.*", "10.*.*.*"],
  partialPrefetching: true,
  experimental: {
    // Keep pages the guest already opened on the phone for 5 minutes, so going back to the menu
    // shows it at once instead of an empty background while the server answers. Every screen
    // still refreshes its own live data (menu, orders, bill) as soon as it opens.
    staleTimes: { dynamic: 300 },
  },
  images: {
    remotePatterns: [
      { protocol: "https", hostname: "images.unsplash.com", pathname: "/photo-*", search: UNSPLASH_PARAMS },
    ],
  },
  turbopack: {
    // keep Turbopack rooted in this project (a stray package-lock.json in the user folder confuses it)
    root: __dirname,
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
