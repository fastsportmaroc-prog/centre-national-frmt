import type { NextConfig } from "next";

/**
 * Ne pas dupliquer NEXT_PUBLIC_* dans `env` : Next les fige au build.
 * Si le build tourne sans .env.local, le client garde des valeurs vides
 * alors que le serveur lit .env.local au runtime → bug login local.
 */
const nextConfig: NextConfig = {
  async headers() {
    return [
      {
        source: "/sw.js",
        headers: [
          { key: "Content-Type", value: "application/javascript; charset=utf-8" },
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
          { key: "Service-Worker-Allowed", value: "/" },
        ],
      },
    ];
  },
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "**.supabase.co",
        pathname: "/storage/v1/object/public/**",
      },
    ],
  },
};

export default nextConfig;
