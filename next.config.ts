import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // @cdktf/hcl2json ships a Go WASM bridge that must be loaded by Node, not bundled by webpack.
  serverExternalPackages: ["@cdktf/hcl2json"],
};

export default nextConfig;
