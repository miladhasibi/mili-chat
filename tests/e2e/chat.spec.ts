import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { env } from "node:process";
import { test, expect, type Page } from "@playwright/test";

const origin = env.APP_ORIGIN ?? "";
const project = env.MILI_E2E ?? "";
if (!/^mili_test_[\da-f]{12}$/u.test(project) || !origin.startsWith("http://localhost:"))
  throw new Error("Use node tests/e2e/run.ts");
const password = "private-test-account";
function invite(...emails: string[]) {
  return execFileSync("pnpm", ["--silent", "run", "create-invite", ...emails], {
    env: { ...env, COMPOSE_FILE: "compose.yaml", COMPOSE_PROJECT_NAME: project },
    encoding: "utf8",
    stdio: "pipe",
  }).trim();
}
async function register(page: Page, name: string) {
  const email = `${name}@example.com`;
  await page.goto(invite(email));
  await page.locator("[name=name]").fill(name);
  await page.locator("[name=email]").fill(email);
  await page.locator("[name=password]").fill(password);
  await page.getByText("ساخت حساب", { exact: true }).click();
  await expect(page.locator("footer")).toContainText(name);
}
async function send(page: Page, text: string) {
  await page.locator("textarea").fill(text);
  await page.getByRole("button", { name: "ارسال", exact: true }).click();
  await expect(page.locator(".bubble time").last()).toBeVisible();
}

test("the invitation command requires one valid email", () => {
  const usage = /pnpm run create-invite user@example\.com/u;
  expect(() => invite()).toThrow(usage);
  expect(() => invite("invalid-email")).toThrow(usage);
  expect(() => invite("one@example.com", "two@example.com")).toThrow(usage);
});

test("invites are scoped and single-use even for simultaneous requests", async ({ request }) => {
  const email = "invite@example.com";
  const token = invite(email).split("/").at(-1);
  const data = { name: "invited", email, password, token };
  const accept = (input: typeof data) =>
    request.post("/api/invitations/accept", { headers: { origin }, data: input });
  expect((await request.post("/api/auth/sign-up/email", { headers: { origin }, data })).ok()).toBe(
    false,
  );
  expect(
    (
      await request.post("/api/invitations/accept", {
        headers: { origin: "https://invalid.example" },
        data,
      })
    ).status(),
  ).toBe(403);
  expect((await accept({ ...data, email: "wrong@example.com" })).status()).toBe(400);
  const results = await Promise.all([accept(data), accept(data)]);
  expect(results.map((r) => r.status()).sort((a, b) => a - b)).toEqual([201, 400]);
});

test("expired invitations cannot be redeemed", async ({ request }) => {
  const email = "expired@example.com";
  const token = invite(email).split("/").at(-1);
  execFileSync("docker", [
    "compose",
    "-f",
    "compose.yaml",
    "-p",
    project,
    "exec",
    "-T",
    "postgres",
    "psql",
    "-U",
    "mili",
    "-d",
    "mili",
    "-c",
    "UPDATE invitations SET expires_at=now()-interval '1 minute' WHERE email='expired@example.com'",
  ]);
  const result = await request.post("/api/invitations/accept", {
    headers: { origin },
    data: { email, password, token, name: "expired" },
  });
  expect(result.status()).toBe(400);
});

test("theme follows the system until overridden and persists across pages", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 680 });
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/");
  const system = page.getByRole("radio", { name: "هماهنگ با سیستم" });
  const dark = page.getByRole("radio", { name: "حالت تاریک" });
  const form = page.locator(".login");
  const background = () => form.evaluate((el) => getComputedStyle(el).backgroundColor);
  await expect(system).toBeChecked();
  const lightColor = await background();
  await page.emulateMedia({ colorScheme: "dark" });
  await expect(form).not.toHaveCSS("background-color", lightColor);
  const darkColor = await background();
  await page.getByRole("radio", { name: "حالت روشن" }).check();
  await expect(form).toHaveCSS("background-color", lightColor);
  await page.emulateMedia({ colorScheme: "light" });
  await dark.check();
  await expect(form).toHaveCSS("background-color", darkColor);
  await page.goto("/invite/example");
  await expect(dark).toBeChecked();
  await expect(form).toHaveCSS("background-color", darkColor);
  expect(await page.evaluate(() => document.body.scrollWidth)).toBe(320);
  await system.check();
  await page.reload();
  await expect(system).toBeChecked();
  await expect(form).toHaveCSS("background-color", lightColor);
});

test("private chat, reply, media, offline recovery and search", async ({ browser, page }) => {
  const bob = await browser.newPage({ viewport: { width: 320, height: 680 } });
  const outsider = await browser.newPage();
  const external = await restrictNetwork(page);
  await Promise.all([register(page, "alice"), register(bob, "bob"), register(outsider, "eve")]);
  await page.getByRole("radio", { name: "حالت تاریک" }).check();
  await page.getByPlaceholder("جست‌وجوی کاربر و پیام").fill("bob");
  await page.getByText("@bob", { exact: true }).click();
  await send(page, "یک کتاب");
  await bob.locator("button.contact").first().click();
  await expect(bob.locator(".bubble")).toContainText("یک کتاب");
  await bob.getByRole("button", { name: "پاسخ" }).first().click();
  await send(bob, "چه کتابی؟");
  await expect(page.locator(".quote")).toHaveText("یک کتاب");
  await page.getByRole("button", { name: "ایموجی" }).click();
  await expect(page.locator(".emoji-panel aside")).toHaveCSS(
    "background-color",
    await page.locator(".compose").evaluate((el) => getComputedStyle(el).backgroundColor),
  );
  await page.locator('.emoji-panel img[src$="/1f600.svg"]').first().click();
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "ارسال", exact: true }).click();
  await expect(bob.locator(".glyph")).toHaveAttribute("src", "/emoji/1f600.svg");
  expect(external).toEqual([]);
  await bob.context().setOffline(true);
  await expect(bob.locator(".offline")).toBeVisible();
  await send(page, "پیام در زمان قطعی");
  await bob.context().setOffline(false);
  await expect(bob.locator(".bubble").filter({ hasText: "پیام در زمان قطعی" })).toHaveCount(1);
  const messages = await page.request.get(`/api/search?q=${encodeURIComponent("كتاب")}`);
  const [hit] = (await messages.json()) as { conversationId: string }[];
  assert(hit);
  const history = `/api/conversations/${hit.conversationId}/messages`;
  expect((await outsider.request.get(history)).status()).toBe(404);
  expect(
    await (await outsider.request.get(`/api/search?q=${encodeURIComponent("كتاب")}`)).json(),
  ).toEqual([]);
  await page.getByRole("button", { name: "جست‌وجو در گفت‌وگو" }).click();
  await page.getByPlaceholder("جست‌وجو در این چت").fill("كتاب");
  await expect(page.locator(".finder .results mark").first()).toHaveText("کتاب");
  await page.locator(".finder .contact").first().click();
  await expect(page.locator(".finder")).toHaveCount(0);
  const forged = await page.request.post(`/api/attachments/${hit.conversationId}?kind=image`, {
    headers: { origin, "content-type": "image/png" },
    data: Buffer.from("not an image"),
  });
  expect(forged.status()).toBe(415);
  await page.locator("input[type=file]").setInputFiles("apps/web/public/icon-192.png");
  await page.getByRole("button", { name: "ارسال فایل" }).click();
  const image = bob.locator('.bubble img[alt="تصویر"]');
  await expect(image).toBeVisible();
  const url = await image.getAttribute("src");
  assert(url);
  expect((await outsider.request.get(url)).status()).toBe(404);
  expect((await bob.request.get(url, { headers: { Range: "bytes=0-15" } })).status()).toBe(206);
  await page.getByRole("button", { name: "ضبط ویس" }).click();
  await expect(page.locator(".recording output")).toContainText("0:01");
  await page.getByText("توقف ضبط").click();
  await page.getByRole("button", { name: "ارسال فایل" }).click();
  await expect(bob.locator("audio")).toBeVisible();
  expect(await bob.evaluate(() => document.body.scrollWidth)).toBe(320);
  await page.getByRole("button", { name: "خروج" }).click();
  await expect(page.locator("[name=email]")).toBeVisible();
  expect((await page.request.get(history)).status()).toBe(401);
  await Promise.all([bob.close(), outsider.close()]);
});

test("offline reload only uses public assets", async ({ page, context }) => {
  await page.goto("/");
  await page.getByRole("radio", { name: "حالت تاریک" }).check();
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
  const urls = await page.evaluate(async () => {
    const lists = await Promise.all(
      (await caches.keys()).map(async (key) => (await caches.open(key)).keys()),
    );
    return lists.flat().map((item) => item.url);
  });
  expect(urls.length).toBeGreaterThan(0);
  expect(urls.some((url) => /\/(?:api|socket\.io)\//u.test(url))).toBe(false);
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByText(/آفلاین/u)).toBeVisible();
  await expect(page.locator("html")).toHaveCSS("color-scheme", "dark");
  await context.setOffline(false);
  await expect(page.locator("[name=email]")).toBeVisible();
});

async function restrictNetwork(page: Page) {
  const external: string[] = [];
  await page.route("**/*", (route) => {
    const url = new URL(route.request().url());
    if (url.protocol.startsWith("http") && url.origin !== origin) {
      external.push(url.origin);
      return route.abort();
    }
    return route.continue();
  });
  return external;
}
