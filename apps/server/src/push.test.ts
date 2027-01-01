import type { Database } from "@mili/database";
import { beforeEach, expect, it, vi } from "vite-plus/test";
import { sendNotification, WebPushError } from "web-push";
import { pushUnread } from "./push.ts";

const execute = vi.hoisted(() => vi.fn());
vi.mock(import("./config.ts"), () => ({}));
vi.mock<{ db: Pick<Database, "execute"> }>(import("./services.ts"), () => ({ db: { execute } }));
vi.mock(import("node:timers/promises"));
vi.mock(import("web-push"), async (original) => ({
  ...(await original()),
  sendNotification: vi.fn(),
}));

beforeEach(() => {
  vi.clearAllMocks();
});
const message = { id: 5, conversationId: "5a618928-499d-4c12-95cc-7566783c40e5" };
const device = {
  session_id: "mobile",
  endpoint: "https://web.push.apple.com/test",
  auth: "auth",
  p256dh: "key",
};

it("pushes only the chat ID to devices without a live notification", async () => {
  execute.mockResolvedValueOnce({ rows: [device, { ...device, session_id: "desktop" }] });
  await pushUnread("reader", message, new Set(["desktop"]));
  expect(sendNotification).toHaveBeenCalledExactlyOnceWith(
    { endpoint: device.endpoint, keys: { auth: device.auth, p256dh: device.p256dh } },
    message.conversationId,
    expect.objectContaining({ TTL: 120 }),
  );
});

it("removes expired subscriptions without interrupting other devices", async () => {
  execute.mockResolvedValueOnce({ rows: [device, { ...device, session_id: "other" }] });
  vi.mocked(sendNotification).mockRejectedValueOnce(
    new WebPushError("gone", 410, {}, "", device.endpoint),
  );
  await pushUnread("reader", message, new Set());
  expect(sendNotification).toHaveBeenCalledTimes(2);
  expect(execute).toHaveBeenCalledTimes(2);
});
