import { defineConfig } from "@playwright/test";
import { env } from "node:process";

export default defineConfig({
  testDir: ".",
  testMatch: "**/*.spec.ts",
  workers: 1,
  timeout: 60000,
  expect: { timeout: 10000 },
  use: {
    baseURL: env.APP_ORIGIN,
    launchOptions: {
      executablePath: env.CHROMIUM_PATH,
      args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"],
    },
  },
});
