import {
  adminPageSize,
  credentialsSchema,
  emailSchema,
  mediaSettingsSchema,
  userActionSchema,
  type ManagedUser,
} from "@mili/shared";
import { hashPassword } from "better-auth/crypto";
import { sql } from "drizzle-orm";
import { Hono, type Context } from "hono";
import * as v from "valibot";
import { adminAuth, changes } from "./auth.ts";
import { issueInvitation } from "./invites.ts";
import { defaults, readSettings } from "./limits.ts";
import { mailEnabled, sendInvitation } from "./mail.ts";
import { db } from "./services.ts";

export const admin = new Hono();
const body = (c: Context) => c.req.json<unknown>().catch(() => null);

// Deliberately expose only these actions. Admin registration is CLI-only.
admin.post("/auth/sign-in/email", async (c) => {
  const data = v.safeParse(credentialsSchema, await body(c));
  if (!data.success) return c.json({ error: "invalid" }, 400);
  return adminAuth.api.signInEmail({
    body: data.output,
    headers: c.req.raw.headers,
    asResponse: true,
  });
});
admin.get("/session", async (c) => {
  const session = await adminAuth.api.getSession({ headers: c.req.raw.headers });
  return c.json(session ? { email: session.user.email, mailEnabled } : null);
});
admin.use("*", async (c, next) => {
  const session = await adminAuth.api.getSession({ headers: c.req.raw.headers });
  if (!session) return c.json({ error: "unauthorized" }, 401);
  return next();
});
admin.post("/auth/sign-out", (c) =>
  adminAuth.api.signOut({ headers: c.req.raw.headers, asResponse: true }),
);
admin.post("/auth/change-password", async (c) => {
  const data = v.safeParse(
    v.object({
      currentPassword: credentialsSchema.entries.password,
      newPassword: v.pipe(v.string(), v.minLength(12), v.maxLength(128)),
    }),
    await body(c),
  );
  if (!data.success) return c.json({ error: "invalid" }, 400);
  return adminAuth.api.changePassword({
    body: { ...data.output, revokeOtherSessions: true },
    headers: c.req.raw.headers,
    asResponse: true,
  });
});

admin.get("/users", async (c) => {
  const q = c.req.query("q")?.trim().toLowerCase() ?? "";
  const after = c.req.query("after");
  if ((after && after.length > 128) || q.length > 254) return c.json({ error: "invalid" }, 400);
  const bounds = after
    ? sql`AND (u.created_at,u.id)<(SELECT created_at,id FROM users WHERE id=${after})`
    : sql.empty();
  const filter = sql`strpos(lower(u.name),${q})>0 OR strpos(lower(u.email),${q})>0`;
  const [results, total] = await Promise.all([
    db.execute<ManagedUser & Record<string, unknown>>(sql`
      SELECT u.id, u.name, u.email, u.banned, to_json(u.created_at) AS "createdAt",
        (SELECT coalesce(sum(bytes),0)::float8 FROM attachments WHERE owner_id=u.id) AS bytes,
        (SELECT count(*)::int FROM sessions WHERE user_id=u.id AND expires_at>now()) AS sessions
      FROM users u WHERE (${filter}) ${bounds} ORDER BY u.created_at DESC,u.id DESC LIMIT ${adminPageSize + 1}`),
    db.execute<{ count: number }>(sql`SELECT count(*)::int AS count FROM users u WHERE ${filter}`),
  ]);
  const users = results.rows.slice(0, adminPageSize);
  return c.json({
    users,
    count: total.rows[0]?.count ?? 0,
    next: results.rows.length > adminPageSize ? users.at(-1)?.id : null,
  });
});

admin.post("/users/:id", async (c) => {
  const id = c.req.param("id");
  const data = v.safeParse(userActionSchema, await body(c));
  if (!data.success) return c.json({ error: "invalid" }, 400);
  const { action } = data.output;
  const hash = action === "password" ? await hashPassword(data.output.password) : null;
  const found = await db.transaction(async (tx) => {
    const owner = await tx.execute(sql`SELECT id FROM users WHERE id=${id} FOR UPDATE`);
    if (!owner.rowCount) return false;
    if (hash) {
      const updated = await tx.execute(sql`UPDATE accounts SET password=${hash}, updated_at=now()
        WHERE user_id=${id} AND provider_id='credential'`);
      if (!updated.rowCount) return false;
    }
    if (action === "ban" || action === "unban")
      await tx.execute(
        sql`UPDATE users SET banned=${action === "ban"}, updated_at=now() WHERE id=${id}`,
      );
    if (action !== "unban") await tx.execute(sql`DELETE FROM sessions WHERE user_id=${id}`);
    return true;
  });
  if (!found) return c.notFound();
  if (action !== "unban") changes.emit("user", id);
  return c.json({ ok: true });
});

admin.get("/invitations", async (c) => {
  const result = await db.execute(sql`SELECT email, to_json(expires_at) AS "expiresAt"
    FROM invitations WHERE expires_at>now() ORDER BY expires_at DESC`);
  return c.json(result.rows);
});
admin.post("/invitations", async (c) => {
  const data = v.safeParse(
    v.object({ email: emailSchema, send: v.optional(v.boolean(), false) }),
    await body(c),
  );
  if (!data.success || (data.output.send && !mailEnabled)) return c.json({ error: "invalid" }, 400);
  const invitation = await issueInvitation(data.output.email);
  if (!invitation) return c.json({ error: "exists" }, 409);
  let delivery = "manual";
  if (data.output.send) {
    try {
      await sendInvitation(invitation.email, invitation.link);
      delivery = "sent";
    } catch (error) {
      console.error("Invitation email failed", error instanceof Error ? error.name : "unknown");
      delivery = "failed";
    }
  }
  return c.json({ ...invitation, delivery }, 201);
});
admin.post("/invitations/revoke", async (c) => {
  const data = v.safeParse(v.object({ email: emailSchema }), await body(c));
  if (!data.success) return c.json({ error: "invalid" }, 400);
  await db.execute(sql`DELETE FROM invitations WHERE email=${data.output.email}`);
  return c.json({ ok: true });
});

admin.get("/settings", async (c) => {
  const [settings, usage] = await Promise.all([
    readSettings(),
    db.execute<{ bytes: number }>(
      sql`SELECT coalesce(sum(bytes),0)::float8 AS bytes FROM attachments`,
    ),
  ]);
  return c.json({ settings, defaults, usedBytes: usage.rows[0]?.bytes ?? 0 });
});
admin.post("/settings", async (c) => {
  const data = v.safeParse(
    v.union([mediaSettingsSchema, v.strictObject({ reset: v.literal(true) })]),
    await body(c),
  );
  if (!data.success) return c.json({ error: "invalid" }, 400);
  const value = "reset" in data.output ? null : JSON.stringify(data.output);
  await db.execute(sql`UPDATE media_settings SET settings=${value}::jsonb WHERE singleton`);
  changes.emit("limits");
  return c.json(value ? data.output : defaults);
});
