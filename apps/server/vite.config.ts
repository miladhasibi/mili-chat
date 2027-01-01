import { defineConfig } from "vite-plus";

export default defineConfig({
  pack: {
    entry: ["src/index.ts", "src/cli.ts"],
    platform: "node",
    fixedExtension: false,
    format: "esm",
    deps: { alwaysBundle: [/^@mili\//] },
    dts: false,
  },
});
