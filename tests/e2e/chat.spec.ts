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

function testPasswordToggle(path: string) {
  test(`show and hide the entered password on ${path}`, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 680 });
    await page.goto(path);
    const field = page.getByLabel("رمز عبور", { exact: true });
    await expect(field).toHaveAttribute("type", "password");
    await field.fill(password);
    await page.getByRole("button", { name: "نمایش رمز عبور" }).click();
    await expect(field).toHaveAttribute("type", "text");
    await expect(field).toHaveValue(password);
    await page.getByRole("button", { name: "پنهان کردن رمز عبور" }).press("Space");
    await expect(field).toHaveAttribute("type", "password");
    await expect(field).toHaveValue(password);
    expect(await page.evaluate(() => document.body.scrollWidth)).toBe(320);
  });
}
testPasswordToggle("/");
testPasswordToggle("/admin");
testPasswordToggle("/invite/example");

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

async function holdFirstMessage(page: Page) {
  let release!: () => void;
  const ready = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.routeWebSocket("**/socket.io/**", (socket) => {
    const server = socket.connectToServer();
    socket.onMessage((data) => {
      if (typeof data === "string" && data.includes('"message:send"'))
        void ready.then(() => server.send(data));
      else server.send(data);
    });
  });
  return release;
}

test("unread messages, live receipts and persistent chat routes", async ({ browser, page }) => {
  // Keep the sign-in rate limit independent of the other chat tests.
  await page.setExtraHTTPHeaders({ "x-real-ip": "192.0.2.21" });
  const reader = await browser.newPage({
    extraHTTPHeaders: { "x-real-ip": "192.0.2.22" },
    viewport: { width: 320, height: 680 },
    serviceWorkers: "block",
  });
  const release = await holdFirstMessage(page);
  await Promise.all([register(page, "writer"), register(reader, "reader")]);
  await page.getByPlaceholder("جست‌وجوی کاربر و پیام").fill("reader");
  await page.getByText("@reader", { exact: true }).click();
  await expect(page).toHaveURL(/\/chat\/[\d\-a-f]{36}$/u);
  const url = page.url();
  await page.locator("textarea").fill("اول");
  await page.getByRole("button", { name: "ارسال", exact: true }).click();
  await expect(page.getByTitle("در انتظار ارسال")).toBeVisible();
  release();
  await expect(page.getByTitle("ارسال شده")).toBeVisible();
  await send(page, "دوم");
  await expect(page.getByTitle("ارسال شده")).toHaveCount(2);
  await expect(page.locator(".unread")).toHaveCount(0);
  const count = reader.locator(".contact .unread");
  await expect(count).toHaveText("۲");
  await expect(reader.locator(".brand .unread")).toHaveText("۲");
  expect(await reader.evaluate(() => document.body.scrollWidth)).toBe(320);
  await expect(reader).toHaveTitle("(۲) میلی چت");
  await expect(reader.locator(".new-message")).toContainText("@writer");
  const room = url.split("/").at(-1);
  const firstId = await page.locator(".bubble").first().getAttribute("id");
  const ownRead = await page.request.post(`/api/conversations/${room}/read`, {
    headers: { origin },
    data: { messageIds: [Number(firstId?.slice(4))] },
  });
  expect(ownRead.ok()).toBe(true);
  await reader.reload();
  await expect(count).toHaveText("۲");
  await reader.locator("button.contact").click();
  await expect(reader).toHaveURL(url);
  await expect(page.getByTitle("دیده شده")).toHaveCount(2);
  await expect(reader.locator(".unread")).toHaveCount(0);
  await expect(reader).toHaveTitle("میلی چت");
  await expect(reader.locator(".bubble [title='دیده شده']")).toHaveCount(0);
  await reader.reload();
  await expect(reader.locator(".thread header")).toContainText("@writer");
  await expect(reader.locator(".bubble")).toHaveCount(2);
  await reader.goBack();
  await expect(reader).toHaveURL(`${origin}/`);
  await reader.goForward();
  await expect(reader).toHaveURL(url);
  await page.reload();
  await expect(page.getByTitle("دیده شده")).toHaveCount(2);

  await reader.evaluate(() => {
    Object.defineProperty(document, "hidden", { configurable: true, value: true });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await send(page, "سوم");
  await expect(reader.locator(".thread header .unread")).toHaveText("۱");
  await expect(reader.locator(".bubble")).toHaveCount(3);
  await expect(page.getByTitle("ارسال شده")).toHaveCount(1);
  await page.context().setOffline(true);
  await expect(page.locator(".offline")).toBeVisible();
  await reader.evaluate(() => {
    Reflect.deleteProperty(document, "hidden");
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await expect(reader.locator(".unread")).toHaveCount(0);
  await page.context().setOffline(false);
  await expect(page.getByTitle("دیده شده")).toHaveCount(3);
  await reader.getByRole("button", { name: "بازگشت" }).click();
  await expect(reader).toHaveURL(`${origin}/`);
  await send(page, "چهارم");
  await reader.locator(".new-message").click();
  await expect(reader).toHaveURL(url);
  await expect(page.getByTitle("دیده شده")).toHaveCount(4);
  await send(page, "پیام بلند\n".repeat(35));
  await expect(page.getByTitle("دیده شده")).toHaveCount(5);
  const timeline = reader.locator(".timeline");
  await timeline.evaluate((el) => el.scrollTo(0, 0));
  await expect(reader.locator(".bubble").first()).toBeInViewport();
  await send(page, "پایین صفحه");
  await expect(reader.locator(".thread header .unread")).toHaveText("۱");
  await expect(reader.locator(".bubble").last()).not.toBeInViewport();
  await reader.getByRole("button", { name: "رفتن به اولین پیام خوانده‌نشده" }).click();
  await expect(page.getByTitle("دیده شده")).toHaveCount(6);
  await page.locator("textarea").press("Escape");
  await expect(page).toHaveURL(`${origin}/`);
  await expect(page.locator(".empty")).toBeVisible();
  await reader.close();
});

async function notices(page: Page) {
  return page.evaluate(async () => {
    const registration = await navigator.serviceWorker.ready;
    return (await registration.getNotifications()).map(({ body, data }) => ({ body, data }));
  });
}

test("notification permission, incoming messages, active chat and mute", async ({
  browser,
  page,
}) => {
  const reader = await browser.newPage({
    viewport: { width: 320, height: 680 },
    permissions: ["notifications"],
    extraHTTPHeaders: { "x-real-ip": "192.0.2.61" },
  });
  await page.setExtraHTTPHeaders({ "x-real-ip": "192.0.2.62" });
  await reader.addInitScript(() => {
    // Keep real service-worker notifications, simulating only the prompt and external provider.
    Object.defineProperty(Notification, "permission", { configurable: true, value: "default" });
    Notification.requestPermission = () => {
      Object.defineProperty(Notification, "permission", { value: "granted" });
      return Promise.resolve("granted");
    };
    PushManager.prototype.subscribe = () => Promise.reject(new Error("offline provider"));
  });
  await page.addInitScript(() => {
    Object.defineProperty(Notification, "permission", { configurable: true, value: "default" });
    Notification.requestPermission = () => {
      Object.defineProperty(Notification, "permission", { value: "denied" });
      return Promise.resolve("denied");
    };
  });
  await Promise.all([register(reader, "notified"), register(page, "notifier")]);
  const prompt = "فعال‌سازی اعلان پیام‌های جدید";
  await page.getByText(prompt).click();
  await expect(page.getByText(/در تنظیمات مرورگر/u)).toBeVisible();
  await reader.getByText(prompt).click();
  await expect(reader.getByText(/فقط تا وقتی/u)).toBeVisible();
  expect(await reader.evaluate(() => document.body.scrollWidth)).toBe(320);
  await page.getByPlaceholder("جست‌وجوی کاربر و پیام").fill("notified");
  await page.getByText("@notified", { exact: true }).click();
  await send(page, "متن خصوصی");
  const id = page.url().split("/").at(-1);
  await expect.poll(() => notices(reader)).toEqual([{ body: "پیام جدید دارید", data: id }]);
  await reader.locator("button.contact").click();
  await reader.bringToFront();
  await expect.poll(() => notices(reader)).toEqual([]);
  await send(reader, "پاسخ خودم");
  await expect(page.getByText("پاسخ خودم", { exact: true }).first()).toBeVisible();
  expect(await notices(reader)).toEqual([]);
  await send(page, "در حال خواندن");
  await expect(page.getByTitle("دیده شده")).toHaveCount(2);
  expect(await notices(reader)).toEqual([]);
  await reader.getByRole("button", { name: "بازگشت" }).click();
  await reader.getByRole("button", { name: "خاموش کردن اعلان‌ها" }).click();
  await expect(reader.getByRole("button", { name: "روشن کردن اعلان‌ها" })).toBeVisible();
  await send(page, "بی‌صدا");
  await expect(reader.locator(".new-message")).toBeVisible();
  expect(await notices(reader)).toEqual([]);
  await reader.close();
});

test("push registration is authenticated, restricted to push services and scoped to the session", async ({
  page,
  request,
}) => {
  const key = "/api/push/key";
  expect((await request.get(key)).status()).toBe(401);
  await page.setExtraHTTPHeaders({ "x-real-ip": "192.0.2.63" });
  await register(page, "subscriber");
  const keys = (await (await page.request.get(key)).json()) as { publicKey: string };
  expect(keys).toEqual({ publicKey: expect.stringMatching(/^B[\w-]{86}$/u) });
  const registerEndpoint = (endpoint: string) =>
    page.request.post("/api/push/subscribe", {
      headers: { origin },
      data: { endpoint, keys: { p256dh: keys.publicKey, auth: "a".repeat(22) } },
    });
  expect((await registerEndpoint("https://127.0.0.1/private")).status()).toBe(400);
  expect((await registerEndpoint("https://fcm.googleapis.com.example.org/test")).status()).toBe(
    400,
  );
  const endpoint = "https://fcm.googleapis.com/fcm/send/test-only";
  await expect(await registerEndpoint(endpoint)).toBeOK();
  await expect(await registerEndpoint(endpoint)).toBeOK();
  const subscriptions = () =>
    execFileSync(
      "docker",
      [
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
        "-Atc",
        `SELECT count(*) FROM push_subscriptions WHERE endpoint='${endpoint}'`,
      ],
      { encoding: "utf8" },
    ).trim();
  expect(subscriptions()).toBe("1");
  await page.getByRole("button", { name: "خروج" }).click();
  await expect(page.getByText("خوش برگشتید")).toBeVisible();
  expect(subscriptions()).toBe("0");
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
  const read = `/api/conversations/${hit.conversationId}/read`;
  const invalid = { headers: { origin }, data: { messageIds: [] } };
  expect((await outsider.request.post(read, invalid)).status()).toBe(404);
  expect((await page.request.post(read, invalid)).status()).toBe(400);
  await outsider.goto(`/chat/${hit.conversationId}`);
  await expect(outsider).toHaveURL(`${origin}/`);
  await expect(outsider.locator(".bubble")).toHaveCount(0);
  expect(
    await (await outsider.request.get(`/api/search?q=${encodeURIComponent("كتاب")}`)).json(),
  ).toEqual([]);
  const search = page.getByRole("button", { name: "جست‌وجو در گفت‌وگو", expanded: false });
  await search.click();
  await expect(page.locator(".finder")).toBeVisible();
  await page.getByRole("button", { name: "بستن جست‌وجو", expanded: true }).click();
  await expect(page.locator(".finder")).toHaveCount(0);
  await search.click();
  await page.getByPlaceholder("جست‌وجو در این چت").fill("كتاب");
  await expect(page.locator(".finder .results mark").first()).toHaveText("کتاب");
  await page.locator(".finder .contact").first().click();
  await expect(page.locator(".finder")).toHaveCount(0);
  await expect(search).toBeVisible();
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
  const photo = page.locator(".bubble").filter({ has: page.getByAltText("تصویر") });
  const photoId = (await photo.getAttribute("id"))?.slice(4);
  const action = `${origin}${history}/${photoId}`;
  const hide = { headers: { origin }, data: { action: "delete", scope: "me" } };
  expect((await outsider.request.post(action, hide)).status()).toBe(404);
  expect(
    (
      await page.request.post(action, {
        headers: { origin },
        data: { action: "edit", text: "invalid" },
      })
    ).status(),
  ).toBe(404);
  await expect(await bob.request.post(action, hide)).toBeOK();
  await expect(image).toHaveCount(0);
  expect((await bob.request.get(url)).status()).toBe(404);
  expect((await page.request.get(url)).status()).toBe(200);
  await expect(
    await page.request.post(action, {
      headers: { origin },
      data: { action: "delete", scope: "everyone" },
    }),
  ).toBeOK();
  await expect(photo).toHaveCount(0);
  expect((await page.request.get(url)).status()).toBe(404);
  await page.getByRole("button", { name: "ضبط ویس" }).click();
  await expect(page.locator(".recording output")).toContainText("0:01");
  await page.getByText("توقف ضبط").click();
  await page.getByRole("button", { name: "ارسال فایل" }).click();
  await expect(bob.locator("audio")).toBeVisible();
  expect(await bob.evaluate(() => document.body.scrollWidth)).toBe(320);
  await outsider.getByPlaceholder("جست‌وجوی کاربر و پیام").fill("bob");
  await outsider.getByText("@bob", { exact: true }).click();
  await send(outsider, "یک گفت‌وگوی دیگر");
  await expect(bob.locator(".back .unread")).toHaveText("۱");
  await expect(bob.locator(".thread header")).toContainText("@alice");
  await bob.locator(".new-message").click();
  await expect(bob.locator(".thread header")).toContainText("@eve");
  await expect(outsider.getByTitle("دیده شده")).toBeVisible();
  await bob.goBack();
  await expect(bob.locator(".thread header")).toContainText("@alice");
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

test("edits and both deletion scopes respect visibility, quotes and receipts", async ({
  browser,
  page,
}) => {
  await page.setExtraHTTPHeaders({ "x-real-ip": "192.0.2.31" });
  const reader = await browser.newPage({
    extraHTTPHeaders: { "x-real-ip": "192.0.2.32" },
    viewport: { width: 320, height: 680 },
  });
  await Promise.all([register(page, "editor"), register(reader, "recipient")]);
  await page.getByPlaceholder("جست‌وجوی کاربر و پیام").fill("recipient");
  await page.getByText("@recipient", { exact: true }).click();
  await send(page, "متن اولیه");
  await reader.locator("button.contact").click();
  await reader.getByRole("button", { name: "پاسخ" }).click();
  await send(reader, "پاسخ من");
  await expect(page.locator(".quote")).toHaveText("متن اولیه");
  const first = page.locator(".bubble").first();
  const id = (await first.getAttribute("id"))?.slice(4);
  const room = page.url().split("/").at(-1);
  const path = `${origin}/api/conversations/${room}/messages/${id}`;
  const post = (who: Page, data: unknown) => who.request.post(path, { headers: { origin }, data });
  expect((await post(reader, { action: "edit", text: "invalid" })).status()).toBe(404);
  expect((await post(reader, { action: "delete", scope: "everyone" })).status()).toBe(404);
  expect((await post(page, { action: "edit", text: "   " })).status()).toBe(400);
  const options = (who: Page) => who.getByRole("button", { name: "گزینه‌های پیام" }).first().click();
  await options(page);
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page).toHaveURL(`${origin}/chat/${room}`);
  await options(page);
  await page.getByRole("button", { name: "ویرایش پیام" }).click();
  const editor = page.getByRole("dialog").locator("textarea");
  await expect(editor).toHaveValue("متن اولیه");
  await editor.fill("متن جدید");
  await page.getByRole("button", { name: "ذخیرهٔ تغییرات" }).click();
  await expect(reader.locator(".quote")).toHaveText("متن جدید");
  await expect(first.locator("time").first()).toContainText("ویرایش‌شده");
  await reader.reload();
  await expect(reader.locator(".quote")).toHaveText("متن جدید");
  await expect(reader.locator(".bubble").first().locator("time").first()).toHaveAttribute(
    "datetime",
    /T/u,
  );
  await options(reader);
  await expect(reader.getByRole("button", { name: "ویرایش پیام" })).toHaveCount(0);
  await reader.getByRole("button", { name: "حذف پیام" }).click();
  await expect(reader.getByRole("button", { name: "حذف برای هر دو طرف" })).toHaveCount(0);
  await reader.getByRole("button", { name: "حذف برای من" }).click();
  await expect(reader.locator(".bubble")).toHaveCount(1);
  await expect(reader.locator(".quote")).toBeDisabled();
  await expect(first).toContainText("متن جدید");
  const search = `${origin}/api/search?q=${encodeURIComponent("جدید")}`;
  expect(await (await reader.request.get(search)).json()).toEqual([]);
  expect(await (await page.request.get(search)).json()).toHaveLength(1);
  await first.getByRole("button", { name: "پاسخ" }).click();
  await send(page, "نقل قول دوباره");
  await expect(reader.locator(".quote")).toHaveText(["پیام حذف شده است", "پیام حذف شده است"]);
  await reader.reload();
  await expect(reader.locator(".timeline")).not.toContainText("متن جدید");
  await expect(reader.locator(".quote")).toHaveCount(2);
  await options(page);
  await page.getByRole("button", { name: "حذف پیام" }).click();
  await page.getByRole("button", { name: "حذف برای هر دو طرف" }).click();
  await expect(page.locator(".bubble")).toHaveCount(2);
  await expect(page.locator(".quote").first()).toBeDisabled();
  expect(await (await page.request.get(search)).json()).toEqual([]);
  await reader.getByRole("button", { name: "بازگشت" }).click();
  await send(page, "حذف نشده");
  await expect(reader.locator(".contact .unread")).toHaveText("۱");
  await page.locator(".bubble").last().getByRole("button", { name: "گزینه‌های پیام" }).click();
  await page.getByRole("button", { name: "حذف پیام" }).click();
  await page.getByRole("button", { name: "حذف برای هر دو طرف" }).click();
  await expect(reader.locator(".contact small")).toHaveText("نقل قول دوباره");
  await expect(reader.locator(".contact .unread")).toHaveCount(0);
  await reader.locator("button.contact").click();
  await expect(reader.locator(".bubble")).toHaveCount(2);
  await reader.context().setOffline(true);
  await expect(reader.locator(".offline")).toBeVisible();
  await page.locator(".bubble").last().getByRole("button", { name: "گزینه‌های پیام" }).click();
  await page.getByRole("button", { name: "حذف پیام" }).click();
  await page.getByRole("button", { name: "حذف برای هر دو طرف" }).click();
  await expect(page.locator(".bubble")).toHaveCount(1);
  await reader.context().setOffline(false);
  await expect(reader.locator(".bubble")).toHaveCount(1);
  await reader.close();
});

test("scrolling loads older conversations and messages without moving the reading position", async ({
  page,
}) => {
  await page.setExtraHTTPHeaders({ "x-real-ip": "192.0.2.33" });
  await register(page, "scroller");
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
    "-v",
    "ON_ERROR_STOP=1",
    "-c",
    `INSERT INTO users(id,name,email,created_at,updated_at)
       SELECT 'peer'||n,'scrollpeer'||n,'peer'||n||'@example.com',now(),now() FROM generate_series(10,69) n;
     INSERT INTO conversations(pair) SELECT 'scrollpeer'||n FROM generate_series(10,69) n;
     INSERT INTO members SELECT c.id,u.id FROM conversations c JOIN users u ON u.name=c.pair OR u.name='scroller'
       WHERE c.pair LIKE 'scrollpeer%';
     INSERT INTO messages(conversation_id,sender_id,body,client_id,seen)
       SELECT c.id,u.id,c.pair,gen_random_uuid(),c.pair<>'scrollpeer10'
       FROM conversations c JOIN users u ON u.name=c.pair WHERE c.pair LIKE 'scrollpeer%' ORDER BY c.pair;
     INSERT INTO messages(conversation_id,sender_id,body,client_id,seen)
       SELECT c.id,'peer69','row-'||lpad(n::text,3,'0'),gen_random_uuid(),true
       FROM conversations c,generate_series(1,120) n WHERE c.pair='scrollpeer69' ORDER BY n;`,
  ]);
  await page.reload();
  await expect(page.locator(".brand .unread")).toHaveText("۱");
  const contacts = page.locator(".contacts");
  const bottom = (el: HTMLElement | SVGElement) => el.scrollTo(0, el.scrollHeight);
  await expect(contacts.locator(".contact").first()).toContainText("scrollpeer69");
  expect(await contacts.locator(".contact").count()).toBeLessThan(30);
  await contacts.evaluate(bottom);
  await expect(contacts.getByText("scrollpeer29", { exact: true }).first()).toBeAttached();
  await contacts.evaluate(bottom);
  await contacts.locator(".contact").last().click();
  await expect(page.locator(".thread header")).toContainText("@scrollpeer10");
  await page.reload();
  await expect(page.locator(".thread header")).toContainText("@scrollpeer10");
  await expect(page.locator(".brand .unread")).toHaveCount(0);
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  let older = 0;
  await page.route(/\/messages\?before=/u, async (route) => {
    older += 1;
    await gate;
    await route.continue();
  });
  await contacts.locator(".contact").first().click();
  const timeline = page.locator(".timeline");
  await expect(timeline.getByText("row-120")).toBeInViewport();
  expect(await timeline.locator(".bubble").count()).toBeLessThan(30);
  expect(older).toBe(0);
  await timeline.evaluate((el) => el.scrollTo(0, 0));
  await expect(timeline.locator(".spinner")).toBeVisible();
  const anchor = timeline.getByText("row-081");
  const position = await anchor.evaluate((el) => el.getBoundingClientRect().top);
  // The pending history response must not bring back a message deleted in the meantime.
  const removed = timeline.locator(".bubble").filter({ hasText: "row-083" });
  const removedId = (await removed.getAttribute("id"))?.slice(4);
  const room = page.url().split("/").at(-1);
  await expect(
    await page.request.post(`/api/conversations/${room}/messages/${removedId}`, {
      headers: { origin },
      data: { action: "delete", scope: "me" },
    }),
  ).toBeOK();
  await expect(removed).toHaveCount(0);
  release();
  await expect(timeline.locator(".spinner")).toHaveCount(0);
  await expect(anchor).toBeInViewport();
  await expect(removed).toHaveCount(0);
  await expect
    .poll(async () =>
      Math.abs((await anchor.evaluate((el) => el.getBoundingClientRect().top)) - position),
    )
    .toBeLessThan(3);
  await page.getByRole("button", { name: "جست‌وجو در گفت‌وگو" }).click();
  await page.getByPlaceholder("جست‌وجو در این چت").fill("row-002");
  await page.locator(".finder .contact").click();
  await expect(timeline.getByText("row-002")).toBeInViewport();
  await expect(timeline.getByText("row-120")).toHaveCount(0);
  await page.getByPlaceholder("جست‌وجوی کاربر و پیام").fill("scrollpeer");
  await expect(contacts.locator(".contact").first()).toContainText("@scrollpeer10");
  await contacts.evaluate(bottom);
  await expect(contacts.getByText("@scrollpeer50")).toBeAttached();
  await contacts.evaluate(bottom);
  await expect(contacts.getByText("@scrollpeer69")).toBeInViewport();
});
