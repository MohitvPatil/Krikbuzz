import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  distDir:
    process.env.NEXT_DIST_DIR ||
    (process.env.NODE_ENV === "production" ? ".next" : ".next-dev"),
  serverExternalPackages: ["oracledb", "ws", "ioredis", "web-push", "bcryptjs"],
};

export default nextConfig;
