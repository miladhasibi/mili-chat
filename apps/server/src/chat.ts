import { isMember } from "./membership.ts";
import { media } from "./media.ts";
import {
  normalize,
  type Conversation,
  type Profile,
  type Message,
  type Outgoing,
  type Receipt,
  readSchema,
  uuidSchema,
  pageSize,
} from "@mili/shared";
import { sql, type SQL } from "drizzle-orm";
import { Hono } from "hono";
import * as v from "valibot";
import { changes, identity, type Env } from "./auth.ts";
import { db } from "./services.ts";

export const chat = new Hono<Env>();
chat.use("*", async (c, next) => {
  const user = await identity(c.req.raw.headers);
  if (!user) return c.json({ error: "unauthorized" }, 401);
  c.set("user", user);
  return next();
});

chat.get("/users", async (c) => {
  const q = c.req.query("q")?.trim().toLowerCase();
  if (!q || !/^[0-9_a-z]{1,32}$/u.test(q)) return c.json([]);
  const results = await db.execute<Profile & Record<string, unknown>>(
    sql`SELECT id,name FROM users WHERE NOT banned AND id<>${c.get("user").id} AND strpos(name,${q})>0 ORDER BY name LIMIT 20`,
  );
  return c.json(results.rows);
});
chat.get("/conversations", async (c) => {
  const me = c.get("user").id;
  const list = await db.execute<Conversation & Record<string, unknown>>(sql`
 SELECT mine.conversation_id AS id,json_build_object('id',u.id,'name',u.name) AS peer,
 m.body AS "lastText",m.sent_at AS "lastAt",unread.*
 FROM members mine JOIN members other ON other.conversation_id=mine.conversation_id AND other.user_id<>mine.user_id
 JOIN users u ON u.id=other.user_id
 LEFT JOIN LATERAL (SELECT body,sent_at FROM messages WHERE conversation_id=mine.conversation_id ORDER BY id DESC LIMIT 1) m ON true
 CROSS JOIN LATERAL (
   SELECT count(*)::int AS "unreadCount", min(id) AS "firstUnreadId"
   FROM messages WHERE conversation_id=mine.conversation_id AND sender_id=other.user_id AND seen=false
 ) unread
 WHERE mine.user_id=${me} ORDER BY m.sent_at DESC NULLS LAST,u.name`);
  return c.json(list.rows);
});
chat.post("/conversations", async (c) => {
  const me = c.get("user").id;
  const result = v.safeParse(
    v.object({ userId: v.pipe(v.string(), v.minLength(1), v.maxLength(128)) }),
    await c.req.json<unknown>().catch(() => null),
  );
  if (!result.success || me === result.output.userId) return c.json({ error: "invalid" }, 400);
  const peer = result.output.userId;
  const id = await db.transaction(async (tx) => {
    const pair = JSON.stringify([me, peer].sort());
    const created = await tx.execute<{ id: string }>(sql`INSERT INTO conversations(pair)
 SELECT ${pair} WHERE EXISTS(SELECT 1 FROM users WHERE NOT banned AND id=${peer})
 ON CONFLICT(pair) DO UPDATE SET pair=excluded.pair RETURNING id`);
    const conversationId = created.rows[0]?.id;
    if (conversationId)
      await tx.execute(
        sql`INSERT INTO members VALUES(${conversationId},${me}),(${conversationId},${peer}) ON CONFLICT DO NOTHING`,
      );
    return conversationId;
  });
  if (!id) return c.notFound();
  return c.json({ id });
});

chat.route("/attachments", media);
const columns = sql`m.id,m.seen,m.attachment_id as "attachmentId",(SELECT a.mime FROM attachments a WHERE a.id=m.attachment_id) as mime,m.reply_id as "replyId",(SELECT left(q.body,120) FROM messages q WHERE q.id=m.reply_id AND q.conversation_id=m.conversation_id) AS quote, m.sent_at as "sentAt",m.client_id as "clientId", m.conversation_id as "conversationId",m.body as text,m.sender_id as "senderId"`;
const queryMessages = async (where: SQL, ascending = false) => {
  const data = await db.execute<Message & Record<string, unknown>>(
    sql`SELECT ${columns} FROM messages m WHERE ${where} ORDER BY m.id ${ascending ? sql`ASC` : sql`DESC`} LIMIT ${pageSize}`,
  );
  return data.rows;
};
chat.get("/conversations/:id/messages", async (c) => {
  const id = c.req.param("id");
  if (!(await isMember(id, c.get("user").id))) return c.notFound();
  const { before, after } = c.req.query();
  const cursor = Number(before ?? after ?? 0);
  if (!Number.isSafeInteger(cursor) || cursor < 0 || cursor > 2147483647)
    return c.json({ error: "cursor" }, 400);
  const bounds = after ? sql`AND m.id>${cursor}` : before ? sql`AND m.id<${cursor}` : sql.empty();
  return c.json(await queryMessages(sql`m.conversation_id=${id} ${bounds}`, Boolean(after)));
});
chat.post("/conversations/:id/read", async (c) => {
  const conversationId = c.req.param("id");
  const reader = c.get("user").id;
  if (!(await isMember(conversationId, reader))) return c.notFound();
  const input = v.safeParse(readSchema, await c.req.json<unknown>().catch(() => null));
  if (!input.success) return c.json({ error: "messages" }, 400);
  const { rows } = await db.execute<{ id: number; sender: string }>(sql`
    UPDATE messages SET seen=true
    WHERE conversation_id=${conversationId} AND sender_id<>${reader}
      AND id IN ${input.output.messageIds} AND seen IS NOT TRUE
    RETURNING id, sender_id AS sender`);
  const sender = rows[0]?.sender;
  if (sender) {
    const receipt: Receipt = { conversationId, messageIds: rows.map((row) => row.id) };
    changes.emit("read", [reader, sender], receipt);
  }
  return c.json({ ok: true });
});
export async function save(sender: string, input: Outgoing) {
  const { conversationId, clientId, text } = input;
  if (!(await isMember(conversationId, sender))) return null;
  if (
    input.replyId &&
    !(
      await db.execute(
        sql`SELECT 1 FROM messages WHERE id=${input.replyId} AND conversation_id=${conversationId}`,
      )
    ).rowCount
  )
    return null;
  const inserted = await db.execute(
    sql`INSERT INTO messages(client_id,conversation_id,sender_id,body,reply_id,attachment_id)
 SELECT ${clientId},${conversationId},${sender},${text},${input.replyId ?? null},${input.attachmentId ?? null}
 WHERE ${input.attachmentId ?? null}::uuid IS NULL OR EXISTS (SELECT 1 FROM attachments WHERE id=${input.attachmentId ?? null} AND conversation_id=${conversationId} AND owner_id=${sender})
 ON CONFLICT DO NOTHING`,
  );
  const [message] = await queryMessages(
    sql`m.sender_id=${sender} AND m.client_id=${clientId} AND m.conversation_id=${conversationId}`,
  );
  if (!message) return null;
  const users = inserted.rowCount
    ? (
        await db.execute<{ user_id: string }>(
          sql`SELECT user_id FROM members WHERE conversation_id=${conversationId}`,
        )
      ).rows
    : [];
  return { message, users: users.map((u) => u.user_id) };
}
chat.get("/search", async (c) => {
  const q = c.req.query("q")?.trim();
  const room = c.req.query("conversationId");
  const before = Number(c.req.query("before") ?? 2147483647);
  if (!q || q.length > 100 || !Number.isSafeInteger(before) || (room && !v.is(uuidSchema, room)))
    return c.json({ error: "query" }, 400);
  const pattern = `%${normalize(q).replaceAll("!", "!!").replaceAll("%", "!%").replaceAll("_", "!_")}%`;
  const filter = room ? sql`AND m.conversation_id=${room}` : sql.empty();
  const hits =
    await queryMessages(sql`m.id<${before} ${filter} AND m.searchable LIKE ${pattern} ESCAPE '!'
 AND EXISTS (SELECT 1 FROM members a WHERE a.conversation_id=m.conversation_id AND a.user_id=${c.get("user").id})`);
  return c.json(hits);
});
