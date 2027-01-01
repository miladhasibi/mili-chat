import { randomBytes } from "node:crypto";
import { execFileSync } from "node:child_process";
import { env } from "node:process";
import { createServer } from "node:net";
import { once } from "node:events";

const portProbe = createServer().listen(0, "127.0.0.1");
await once(portProbe, "listening");
const address = portProbe.address();
if (!address || typeof address === "string") throw new Error("No local port available");
portProbe.close();
const secret = () => randomBytes(32).toString("hex");
const project = `mili_test_${secret().slice(0, 12)}`;
const settings = {
  ...env,
  MILI_E2E: project,
  APP_PORT: String(address.port),
  APP_ORIGIN: `http://localhost:${address.port}`,
  RUSTFS_ACCESS_KEY: "milie2e",
  RUSTFS_SECRET_KEY: secret().slice(0, 40),
  POSTGRES_PASSWORD: secret(),
  BETTER_AUTH_SECRET: secret(),
  SMTP_HOST: "",
  SMTP_FROM: "",
  SMTP_USER: "",
  SMTP_PASSWORD: "",
  SMTP_PORT: "587",
  MAX_IMAGE_MB: "10",
  MAX_VIDEO_MB: "100",
  MAX_VOICE_SECONDS: "5",
};
function compose(...args: string[]) {
  execFileSync("docker", ["compose", "-f", "compose.yaml", "-p", project, ...args], {
    env: settings,
    stdio: "inherit",
  });
}
try {
  compose("up", "-d", "--build", "--wait", "--wait-timeout", "120");
  execFileSync(
    "pnpm",
    ["exec", "playwright", "test", "--config", "tests/e2e/playwright.config.ts"],
    { env: settings, stdio: "inherit" },
  );
} finally {
  // Only this randomly named test project's volumes and image are disposable.
  compose("down", "--volumes", "--rmi", "local", "--timeout", "2");
}
