import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { env } from "node:process";
import { test, expect, type Page, type APIRequestContext } from "@playwright/test";

// Emulate separate clients behind the reverse proxy so unrelated tests do not share the sign-in rate limit.
test.use({ extraHTTPHeaders: { "x-real-ip": "192.0.2.10" } });

const project = env.MILI_E2E ?? "";
const origin = env.APP_ORIGIN ?? "";
if (!/^mili_test_[\da-f]{12}$/u.test(project) || !origin.startsWith("http://localhost:"))
  throw new Error("Use node tests/e2e/run.ts");

function cli(script: string, email: string) {
  return execFileSync("pnpm", ["--silent", "run", script, email], {
    env: { ...env, COMPOSE_FILE: "compose.yaml", COMPOSE_PROJECT_NAME: project },
    encoding: "utf8",
    stdio: "pipe",
  }).trim();
}
function post(request: APIRequestContext, path: string, data: unknown) {
  return request.post(`/api/${path}`, { headers: { origin }, data });
}
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
async function login(page: Page, email: string, password: string) {
  await page.goto("/admin");
  await page.locator("[name=email]").fill(email);
  await page.locator("[name=password]").fill(password);
  await button(page, "ورود").click();
  await expect(page.getByRole("heading", { name: "پنل مدیریت" })).toBeVisible();
}

test("administrators invite themselves as independent chat users and manage their sessions", async ({
  page,
  browser,
}) => {
  const email = "operator@example.com";
  const secret = cli("create-admin", email);
  const credentials = { email, password: secret };
  expect((await post(page.request, "admin/auth/sign-up/email", credentials)).ok()).toBe(false);
  expect((await page.request.get("/api/admin/users")).status()).toBe(401);
  expect((await post(page.request, "auth/sign-in/email", credentials)).ok()).toBe(false);
  await login(page, email, secret);
  expect((await page.request.get("/api/conversations")).status()).toBe(401);
  expect((await page.request.get("/api/attachments/limits")).status()).toBe(401);
  expect(
    (
      await page.request.post("/api/admin/invitations", {
        data: { email },
        headers: { origin: "https://invalid.example" },
      })
    ).status(),
  ).toBe(403);
  expect(await (await page.request.get("/api/admin/users?q=operator")).json()).toMatchObject({
    count: 0,
  });
  await button(page, "دعوت کاربر").click();
  await page.getByLabel("ایمیل گیرنده", { exact: true }).fill(email);
  await button(page, "ساخت لینک دعوت").click();
  const url = await page.getByLabel("لینک دعوت", { exact: true }).inputValue();
  const user = await browser.newPage({ extraHTTPHeaders: { "x-real-ip": "192.0.2.12" } });
  const password = "initial-chat-password";
  await user.goto(url);
  await user.locator("[name=name]").fill("operator");
  await user.locator("[name=email]").fill(email);
  await user.locator("[name=password]").fill(password);
  await button(user, "ساخت حساب").click();
  await expect(user.locator("footer")).toContainText("operator");
  expect((await user.request.get(`${origin}/api/admin/users`)).status()).toBe(401);
  expect(
    (
      await user.request.post(`${origin}/api/admin/settings`, {
        data: { reset: true },
        headers: { origin },
      })
    ).status(),
  ).toBe(401);
  await button(page, "کاربران").click();
  await page.getByPlaceholder("نام کاربری یا ایمیل").fill("operator");
  const manage = button(page, "مدیریت operator");
  await manage.click();
  await button(page, "تغییر رمز عبور").click();
  const updated = "changed-chat-password";
  await page.locator("[name=password]").fill(updated);
  await page.locator("[name=repeat]").fill(updated);
  await button(page, "نمایش تکرار رمز جدید").click();
  await expect(page.locator("[name=repeat]")).toHaveAttribute("type", "text");
  await expect(page.locator("[name=password]")).toHaveAttribute("type", "password");
  await button(page, "پنهان کردن تکرار رمز جدید").click();
  await button(page, "تأیید").click();
  await expect(user.locator("[name=email]")).toBeVisible();
  const signIn = (pass: string) =>
    user.request.post(`${origin}/api/auth/sign-in/email`, {
      headers: { origin, "x-real-ip": "192.0.2.11" },
      data: { email, password: pass },
    });
  expect((await signIn(password)).status()).toBe(401);
  await expect(await signIn(updated)).toBeOK();
  await user.reload();
  await expect(user.locator("footer")).toContainText("operator");
  await manage.click();
  await button(page, "مسدود کردن").click();
  await button(page, "تأیید").click();
  await expect(user.locator("[name=email]")).toBeVisible();
  expect((await signIn(updated)).status()).toBe(401);
  await page.setViewportSize({ width: 320, height: 680 });
  await expect(page.getByText("مسدود", { exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.body.scrollWidth)).toBe(320);
  await manage.click();
  await button(page, "رفع مسدودیت").click();
  await button(page, "تأیید").click();
  await expect(page.getByText("فعال", { exact: true })).toBeVisible();
  await expect(await signIn(updated)).toBeOK();
  await manage.click();
  await button(page, "خروج از همهٔ دستگاه‌ها").click();
  await button(page, "تأیید").click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect(await (await user.request.get(`${origin}/api/auth/get-session`)).json()).toBeNull();
  await user.close();

  await button(page, "حساب مدیر").click();
  await page.locator("[name=currentPassword]").fill(secret);
  const next = "new-password-for-management";
  await page.locator("[name=newPassword]").fill(next);
  await page.locator("[name=repeat]").fill(next);
  await button(page, "نمایش رمز جدید مدیر").click();
  await expect(page.locator("[name=newPassword]")).toHaveAttribute("type", "text");
  await expect(page.locator("[name=currentPassword]")).toHaveAttribute("type", "password");
  await expect(page.locator("[name=repeat]")).toHaveAttribute("type", "password");
  await button(page, "تغییر رمز مدیر").click();
  await expect(page.getByText("رمز مدیریت تغییر کرد.")).toBeVisible();
  await expect(page.locator("[name=newPassword]")).toHaveValue("");
  await expect(page.locator("[name=newPassword]")).toHaveAttribute("type", "password");
  await button(page, "خروج از مدیریت").click();
  await expect(page.getByText("ورود مدیر")).toBeVisible();
  await login(page, email, next);
  const reset = cli("reset-admin", email);
  expect((await page.request.get("/api/admin/users")).status()).toBe(401);
  await login(page, email, reset);
});

test("invitations can be revoked and upload limits apply to concurrent writes", async ({
  page,
  request,
}) => {
  const email = "storage-admin@example.com";
  await login(page, email, cli("create-admin", email));
  const recipient = "files@example.com";
  const invite = () => post(page.request, "admin/invitations", { email: recipient });
  const data = { name: "files", email: recipient, password: "independent-user" };
  const accept = async () => {
    const { link } = (await (await invite()).json()) as { link: string };
    return { ...data, token: link.split("/").at(-1) };
  };
  const old = await accept();
  expect((await post(page.request, "admin/invitations/revoke", { email: recipient })).ok()).toBe(
    true,
  );
  expect((await post(request, "invitations/accept", old)).status()).toBe(400);
  expect((await post(request, "invitations/accept", await accept())).status()).toBe(201);
  await expect(await post(request, "auth/sign-in/email", data)).toBeOK();
  const peer = "filepeer@example.com";
  const token = cli("create-invite", peer).split("/").at(-1);
  expect(
    (
      await post(request, "invitations/accept", { ...data, name: "filepeer", email: peer, token })
    ).status(),
  ).toBe(201);
  const [user] = (await (await request.get("/api/users?q=filepeer")).json()) as { id: string }[];
  assert(user);
  const room = (await (await post(request, "conversations", { userId: user.id })).json()) as {
    id: string;
  };
  expect((await post(page.request, "admin/settings", { imageMB: -1 })).status()).toBe(400);
  await button(page, "فضای ذخیره‌سازی").click();
  await page.locator("[name=imageMB]").fill("1");
  await page.locator("[name=userMB]").fill("1");
  await button(page, "ذخیرهٔ محدودیت‌ها").click();
  await expect(page.getByText("محدودیت‌ها ذخیره شدند.")).toBeVisible();
  expect(await (await request.get("/api/attachments/limits")).json()).toMatchObject({
    image: 1048576,
  });
  const upload = (length: number) =>
    request.post(`/api/attachments/${room.id}?kind=image`, {
      headers: { origin, "content-type": "image/png" },
      data: Buffer.concat([readFileSync("apps/web/public/icon-192.png"), Buffer.alloc(length)]),
    });
  expect((await upload(1048576)).status()).toBe(413);
  const results = await Promise.all([upload(600000), upload(600000)]);
  expect(results.map((r) => r.status()).sort((a, b) => a - b)).toEqual([201, 409]);
  await expect(
    await post(page.request, "admin/settings", {
      imageMB: 1,
      videoMB: 10,
      voiceSeconds: 30,
      userMB: 0,
      totalMB: 1,
    }),
  ).toBeOK();
  expect((await upload(600000)).status()).toBe(409);
  await button(page, "بازگشت به تنظیمات سرور").click();
  await button(page, "تأیید بازگشت").click();
  await expect(page.locator("[name=imageMB]")).toHaveValue("10");
  expect(await (await request.get("/api/attachments/limits")).json()).toMatchObject({
    image: 10485760,
  });
});

test("admin users load on scroll and reset on a new search", async ({ page }) => {
  const email = "paging-admin@example.com";
  const secret = cli("create-admin", email);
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
    `INSERT INTO users(id,name,email,created_at,updated_at)
      SELECT 'paged'||n,'paged'||n,'paged'||n||'@example.com',now(),now() FROM generate_series(10,49) n`,
  ]);
  await login(page, email, secret);
  const search = page.getByPlaceholder("نام کاربری یا ایمیل");
  await search.fill("paged");
  const list = page.locator(".admin-users");
  await expect(page.locator(".admin-count")).toHaveText("۴۰");
  await expect(list.locator(".admin-user").first()).toContainText("@paged49");
  expect(await list.locator(".admin-user").count()).toBeLessThan(20);
  await list.evaluate((el) => el.scrollTo(0, el.scrollHeight));
  await expect(button(page, "مدیریت paged24")).toBeAttached();
  await list.evaluate((el) => el.scrollTo(0, el.scrollHeight));
  await button(page, "مدیریت paged10").click();
  await expect(page.getByRole("dialog")).toContainText("@paged10");
  await button(page, "بستن").click();
  await search.fill("paged45");
  await expect(list.locator(".admin-user")).toHaveCount(1);
  await expect(button(page, "مدیریت paged45")).toBeInViewport();
});
