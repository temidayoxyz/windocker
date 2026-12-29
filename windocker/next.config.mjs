import { readFileSync } from "node:fs";
const version = readFileSync("../Cargo.toml", "utf8")
  .split("[workspace.package]")[1]
  .match(/^version\s*=\s*"([^"]+)"/m)[1];
export default {
  output: "export",
  trailingSlash: true,
  basePath: "/windocker",
  images: { unoptimized: true },
  devIndicators: false,
  env: { NEXT_PUBLIC_VERSION: version },
};
