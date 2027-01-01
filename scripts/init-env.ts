import { randomBytes } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";

const sizes = {
  BETTER_AUTH_SECRET: 32,
  POSTGRES_PASSWORD: 32,
  RUSTFS_SECRET_KEY: 20,
};

let contents = readFileSync(".env.example", "utf8");
for (const [key, bytes] of Object.entries(sizes)) {
  const placeholder = new RegExp(`^${key}=$`, "mu");
  if (!placeholder.test(contents)) throw new Error(`Missing empty ${key} in .env.example`);
  contents = contents.replace(placeholder, `${key}=${randomBytes(bytes).toString("hex")}`);
}

try {
  writeFileSync(".env", contents, { flag: "wx", mode: 0o600 });
  process.stdout.write("Created .env. Check APP_ORIGIN before starting Docker Compose.\n");
} catch (error) {
  if (!(error instanceof Error && "code" in error && error.code === "EEXIST")) throw error;
  process.stdout.write(".env already exists. No changes made.\n");
}
