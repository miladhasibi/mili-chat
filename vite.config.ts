import type { OxlintConfig } from "vite-plus/lint";
import { defineConfig as fullstacks } from "@fullstacksjs/oxlint-config";
import { defineConfig } from "vite-plus";

const preset = fullstacks({
  modules: { react: true, nodejs: true, vitest: true },
  options: { typeAware: true, typeCheck: true },
}) as OxlintConfig;

export default defineConfig({
  staged: { "*": "vp check --fix" },
  fmt: { ignorePatterns: ["**/dist/**", "pnpm-lock.yaml", "test-results/**"] },
  lint: {
    ...preset,
    jsPlugins: [
      ...(preset.jsPlugins ?? []),
      { name: "vite-plus", specifier: "vite-plus/oxlint-plugin" },
    ],
    rules: { ...preset.rules, "vite-plus/prefer-vite-plus-imports": "error" },
    ignorePatterns: ["**/dist/**", "test-results/**"],
  },
  // Setup scripts must run every time and invitation links must never be replayed.
  run: { cache: { scripts: false, tasks: true } },
  test: { include: ["**/*.test.ts"] },
});
