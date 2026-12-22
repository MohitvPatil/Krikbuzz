import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  distDir: process.env.NEXT_DIST_DIR || ".next",
  serverExternalPackages: ["oracledb", "ws", "ioredis", "web-push", "bcryptjs"],
};

export default nextConfig;
