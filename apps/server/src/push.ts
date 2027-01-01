import { setTimeout as delay } from "node:timers/promises";
import type { Message } from "@mili/shared";
import { sql } from "drizzle-orm";
import { Hono } from "hono";
import * as v from "valibot";
import { generateVAPIDKeys, sendNotification, setVapidDetails, WebPushError } from "web-push";
import type { Env } from "./auth.ts";
import { config } from "./config.ts";
import { visibleMessage } from "./membership.ts";
import { db } from "./services.ts";

export const push = new Hono<Env>();
let publicKey: string;

export async function initializePush() {
  const keys = generateVAPIDKeys();
  await db.execute(sql`INSERT INTO push_keys(public_key,private_key)
    VALUES(${keys.publicKey},${keys.privateKey}) ON CONFLICT DO NOTHING`);
  const { rows } = await db.execute<{ public_key: string; private_key: string }>(
    sql`SELECT public_key,private_key FROM push_keys`,
  );
  const stored = rows[0];
  if (!stored) throw new Error("Missing Web Push keys");
  const subject = config.APP_ORIGIN.startsWith("https:")
    ? config.APP_ORIGIN
    : "mailto:admin@localhost";
  setVapidDetails(subject, stored.public_key, stored.private_key);
  publicKey = stored.public_key;
}

push.get("/key", (c) => c.json({ publicKey }));

// The endpoint comes from a client and becomes an outbound request from our server.
const subscription = v.object({
  endpoint: v.pipe(
    v.string(),
    v.maxLength(2048),
    v.url(),
    v.check((value) => {
      const url = URL.parse(value);
      if (!url) return false;
      const { protocol, hostname, port, username, password, hash, pathname } = url;
      if (protocol !== "https:" || port || username || password || hash || pathname === "/")
        return false;
      return (
        hostname === "fcm.googleapis.com" ||
        hostname === "updates.push.services.mozilla.com" ||
        hostname.endsWith(".push.apple.com") ||
        hostname.endsWith(".notify.windows.com")
      );
    }),
  ),
  keys: v.object({
    p256dh: v.pipe(v.string(), v.regex(/^B[\w-]{86}$/u)),
    auth: v.pipe(v.string(), v.regex(/^[\w-]{22}$/u)),
  }),
});

push.post("/subscribe", async (c) => {
  const parsed = v.safeParse(subscription, await c.req.json<unknown>().catch(() => null));
  if (!parsed.success) return c.json({ error: "subscription" }, 400);
  const { endpoint, keys } = parsed.output;
  const session = c.get("sessionId");
  await db.transaction(async (tx) => {
    // A browser reuses its endpoint across sign-ins. Keep it attached to one session only.
    await tx.execute(
      sql`DELETE FROM push_subscriptions WHERE endpoint=${endpoint} AND session_id<>${session}`,
    );
    await tx.execute(sql`INSERT INTO push_subscriptions(session_id,endpoint,p256dh,auth)
      VALUES(${session},${endpoint},${keys.p256dh},${keys.auth})
      ON CONFLICT(session_id) DO UPDATE SET endpoint=excluded.endpoint,p256dh=excluded.p256dh,auth=excluded.auth`);
  });
  return c.json({ ok: true });
});

push.post("/unsubscribe", async (c) => {
  await db.execute(sql`DELETE FROM push_subscriptions WHERE session_id=${c.get("sessionId")}`);
  return c.json({ ok: true });
});

interface Device extends Record<string, unknown> {
  session_id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
}
async function send(device: Device, conversation: string) {
  const { endpoint, p256dh, auth } = device;
  try {
    await sendNotification({ endpoint, keys: { p256dh, auth } }, conversation, {
      TTL: 120,
      urgency: "high",
      timeout: 5000,
    });
  } catch (error) {
    if (error instanceof WebPushError && [404, 410].includes(error.statusCode)) {
      await db.execute(
        sql`DELETE FROM push_subscriptions WHERE session_id=${device.session_id} AND endpoint=${endpoint}`,
      );
    } else {
      console.warn(
        "Web Push failed",
        error instanceof WebPushError ? error.statusCode : "unavailable",
      );
    }
  }
}

export async function pushUnread(
  recipient: string,
  message: Pick<Message, "id" | "conversationId">,
  handled: ReadonlySet<string>,
) {
  // Give active tabs time to display a local alert or report the message as read.
  await delay(1500);
  const { rows } = await db.execute<Device>(sql`
    SELECT p.* FROM push_subscriptions p JOIN sessions s ON s.id=p.session_id
    JOIN users u ON u.id=s.user_id JOIN messages m ON m.id=${message.id}
    WHERE u.id=${recipient} AND NOT u.banned AND s.expires_at>now()
      AND m.seen=false AND ${visibleMessage(recipient)}`);
  await Promise.all(
    rows
      .filter((row) => !handled.has(row.session_id))
      .map((row) => send(row, message.conversationId)),
  );
}
