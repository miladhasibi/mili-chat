import { EventEmitter } from "node:events";

import { adminSchema, schema } from "@mili/database";
import { credentialsSchema, inviteSchema, type Profile } from "@mili/shared";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { sql } from "drizzle-orm";
import { Hono } from "hono";
import * as v from "valibot";
import { config } from "./config.ts";
import { digest } from "./invites.ts";
import { db } from "./services.ts";

export const changes = new EventEmitter();
type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];
function createAuth(connection: typeof db | Transaction, management = false) {
  return betterAuth({
    database: drizzleAdapter(connection, {
      provider: "pg",
      schema: management ? adminSchema : schema,
    }),
    basePath: management ? "/api/admin/auth" : "/api/auth",
    session: management ? { expiresIn: 8 * 60 * 60, disableSessionRefresh: true } : undefined,
    secret: config.BETTER_AUTH_SECRET,
    baseURL: config.APP_ORIGIN,
    trustedOrigins: [config.APP_ORIGIN],
    emailAndPassword: { enabled: true, autoSignIn: false },
    advanced: {
      ipAddress: { ipAddressHeaders: ["x-real-ip"] },
      ...(management && {
        cookiePrefix: "mili-admin",
        defaultCookieAttributes: { path: "/api/admin", sameSite: "strict" as const },
      }),
    },
  });
}
const auth = createAuth(db);
export const adminAuth = createAuth(db, true);
export interface Env {
  Variables: { user: Profile; sessionId: string };
}
export async function getSession(headers: Headers) {
  const session = await auth.api.getSession({ headers });
  if (!session) return null;
  const active = await db.execute(
    sql`SELECT 1 FROM users WHERE id=${session.user.id} AND NOT banned`,
  );
  return active.rowCount ? session : null;
}
export async function identity(headers: Headers) {
  const active = await getSession(headers);
  return active ? { id: active.user.id, name: active.user.name } : null;
}
const attempts = new Map<string, { count: number; until: number }>();
export const access = new Hono<Env>();
access.use("*", async (c, next) => {
  if (c.req.method === "POST" && c.req.header("origin") !== config.APP_ORIGIN)
    return c.json({ error: "origin" }, 403);
  if (
    c.req.method === "POST" &&
    [
      "/api/auth/sign-in/email",
      "/api/invitations/accept",
      "/api/admin/auth/sign-in/email",
      "/api/admin/auth/change-password",
    ].includes(c.req.path)
  ) {
    const now = Date.now();
    const key = `${c.req.path}:${c.req.header("x-real-ip") ?? "local"}`;
    for (const [ip, entry] of attempts) if (entry.until <= now) attempts.delete(ip);
    const current = attempts.get(key) ?? { count: 0, until: now + 60_000 };
    attempts.set(key, current);
    current.count += 1;
    if (current.count > 15) return c.json({ error: "rate" }, 429);
  }
  return next();
});
access.get("/auth/get-session", async (c) => c.json(await identity(c.req.raw.headers)));
access.post("/auth/sign-in/email", async (c) => {
  const data = v.safeParse(credentialsSchema, await c.req.json<unknown>().catch(() => null));
  if (!data.success) return c.json({ error: "invalid" }, 400);
  const headers = new Headers(c.req.raw.headers);
  headers.delete("content-length");
  headers.set("content-type", "application/json");
  // Serialize sign-in with password changes, bans and forced logout.
  return db.transaction(async (tx) => {
    const user = await tx.execute<{ banned: boolean }>(
      sql`SELECT banned FROM users WHERE email=${data.output.email} FOR SHARE`,
    );
    if (user.rows[0]?.banned) return c.json({ error: "unauthorized" }, 401);
    return createAuth(tx).handler(
      new Request(c.req.url, {
        method: "POST",
        headers,
        body: JSON.stringify(data.output),
      }),
    );
  });
});
access.post("/auth/sign-out", async (c) => {
  const current = await auth.api.getSession({ headers: c.req.raw.headers });
  const result = await auth.handler(c.req.raw);
  if (current && result.ok) changes.emit("session", current.session.id);
  return result;
});
access.post("/invitations/accept", async (c) => {
  const data = v.safeParse(inviteSchema, await c.req.json<unknown>().catch(() => null));
  if (!data.success) return c.json({ error: "invalid" }, 400);
  const { token, ...body } = data.output;
  try {
    await db.transaction(async (tx) => {
      const used = await tx.execute(
        sql`DELETE FROM invitations WHERE email=${body.email} AND digest=${digest(token)} AND expires_at>now() RETURNING email`,
      );
      if (used.rowCount !== 1) throw new Error("Invalid invitation");
      await createAuth(tx).api.signUpEmail({ body });
    });
    return c.json({ ok: true }, 201);
  } catch (error) {
    if (error instanceof Error && error.message !== "Invalid invitation")
      console.error("Signup refused", error.name);
    return c.json({ error: "invitation" }, 400);
  }
});
