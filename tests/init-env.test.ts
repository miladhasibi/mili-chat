import { execFileSync } from "node:child_process";
import { copyFileSync, mkdtempSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseEnv } from "node:util";
import { expect, it } from "vite-plus/test";

it("creates private credentials once and preserves the existing environment on rerun", () => {
  const cwd = mkdtempSync(join(tmpdir(), "mili-init-"));
  const file = join(cwd, ".env");
  const script = join(import.meta.dirname, "../scripts/init-env.ts");
  const run = () => execFileSync(process.execPath, [script], { cwd, encoding: "utf8" });
  try {
    copyFileSync(".env.example", join(cwd, ".env.example"));
    const output = run();
    const contents = readFileSync(file, "utf8");
    const values = parseEnv(contents);
    expect(statSync(file).mode & 0o777).toBe(0o600);
    expect(values.APP_ORIGIN).toBe("http://localhost:3000");
    expect(values.BETTER_AUTH_SECRET).toMatch(/^[0-9a-f]{64}$/u);
    expect(values.POSTGRES_PASSWORD).toMatch(/^[0-9a-f]{64}$/u);
    expect(values.POSTGRES_PASSWORD).not.toBe(values.BETTER_AUTH_SECRET);
    expect(values.RUSTFS_SECRET_KEY).toMatch(/^[0-9a-f]{40}$/u);
    expect(output).not.toContain(values.BETTER_AUTH_SECRET);
    run();
    expect(readFileSync(file, "utf8")).toBe(contents);
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});
