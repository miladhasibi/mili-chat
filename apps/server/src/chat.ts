import { isMember, visibleMessage } from "./membership.ts";
import { discardAttachment, media } from "./media.ts";
import {
  normalize,
  type Conversation,
  type ConversationPage,
  type MessageChange,
  messageId,
  messageActionSchema,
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
import { changes, getSession, type Env } from "./auth.ts";
import { push } from "./push.ts";
import { db } from "./services.ts";

export const chat = new Hono<Env>();
chat.use("*", async (c, next) => {
  const active = await getSession(c.req.raw.headers);
  if (!active) return c.json({ error: "unauthorized" }, 401);
  c.set("user", { id: active.user.id, name: active.user.name });
  c.set("sessionId", active.session.id);
  return next();
});
chat.route("/push", push);

chat.get("/users", async (c) => {
  const q = c.req.query("q")?.trim().toLowerCase();
  if (!q || !/^[0-9_a-z]{1,32}$/u.test(q)) return c.json([]);
  const after = c.req.query("after") ?? "";
  if (after && !/^[0-9_a-z]{3,32}$/u.test(after)) return c.json({ error: "cursor" }, 400);
  const results = await db.execute<Profile & Record<string, unknown>>(
    sql`SELECT id,name FROM users WHERE NOT banned AND id<>${c.get("user").id}
      AND name>${after} AND strpos(name,${q})>0 ORDER BY name LIMIT ${pageSize}`,
  );
  return c.json(results.rows);
});

function conversations(me: string, room?: string) {
  return sql`
    SELECT mine.conversation_id AS id,json_build_object('id',u.id,'name',u.name) AS peer,
      left(m.body,160) AS "lastText",to_json(m.sent_at) AS "lastAt",coalesce(m.id,0) AS latest, u.name, unread.*
    FROM members mine JOIN members other ON other.conversation_id=mine.conversation_id AND other.user_id<>mine.user_id
    JOIN users u ON u.id=other.user_id
    LEFT JOIN LATERAL (
      SELECT id,body,sent_at FROM messages m WHERE m.conversation_id=mine.conversation_id
      AND ${visibleMessage(me)} ORDER BY id DESC LIMIT 1
    ) m ON true
    CROSS JOIN LATERAL (
      SELECT count(*)::int AS "unreadCount", min(id) AS "firstUnreadId"
      FROM messages m WHERE m.conversation_id=mine.conversation_id AND sender_id=other.user_id
      AND seen=false AND ${visibleMessage(me)}
    ) unread
    WHERE mine.user_id=${me} ${room ? sql`AND mine.conversation_id=${room}` : sql.empty()}`;
}
chat.get("/conversations", async (c) => {
  const after = c.req.query("after");
  const [latest, name] = after?.split(":") ?? [];
  if (after && (!/^\d{1,10}:[0-9_a-z]{3,32}$/u.test(after) || Number(latest) > 2147483647))
    return c.json({ error: "cursor" }, 400);
  const bounds = after
    ? sql`WHERE latest<${latest} OR (latest=${latest} AND name>${name})`
    : sql.empty();
  const { rows } = await db.execute<
    Conversation & Record<string, unknown> & { totalUnread: number }
  >(sql`
    WITH chats AS (${conversations(c.get("user").id)}),
    totals AS (SELECT *,sum("unreadCount") OVER ()::int AS "totalUnread" FROM chats)
    SELECT * FROM totals ${bounds} ORDER BY latest DESC,name LIMIT ${pageSize + 1}`);
  const page = rows.slice(0, pageSize);
  const last = page.at(-1);
  return c.json({
    conversations: page,
    totalUnread: rows[0]?.totalUnread ?? 0,
    next: rows.length > pageSize && last ? `${last.latest}:${last.peer.name}` : null,
  } satisfies ConversationPage);
});

// A direct link or a search hit may point beyond the loaded sidebar pages.
chat.get("/conversations/:id", async (c) => {
  const id = c.req.param("id");
  if (!v.is(uuidSchema, id)) return c.json(null);
  const { rows } = await db.execute<Conversation & Record<string, unknown>>(
    conversations(c.get("user").id, id),
  );
  return c.json(rows[0] ?? null);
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
async function queryMessages(viewer: string, where: SQL, ascending = false) {
  const data = await db.execute<Message & Record<string, unknown>>(sql`
    SELECT m.id,m.seen,m.attachment_id AS "attachmentId",a.mime,m.reply_id AS "replyId",
      left(q.body,120) AS quote, to_json(m.sent_at) AS "sentAt",to_json(m.edited_at) AS "editedAt",
      m.client_id AS "clientId", m.conversation_id AS "conversationId",m.body AS text,m.sender_id AS "senderId"
    FROM messages m LEFT JOIN attachments a ON a.id=m.attachment_id
    LEFT JOIN messages q ON q.id=m.reply_id AND q.conversation_id=m.conversation_id AND ${visibleMessage(viewer, sql`q`)}
    WHERE ${visibleMessage(viewer)} AND ${where}
    ORDER BY m.id ${ascending ? sql`ASC` : sql`DESC`} LIMIT ${pageSize}`);
  return data.rows;
}
chat.get("/conversations/:id/messages", async (c) => {
  const id = c.req.param("id");
  if (!(await isMember(id, c.get("user").id))) return c.notFound();
  const { before, after } = c.req.query();
  const cursor = Number(before ?? after ?? 0);
  if (!Number.isSafeInteger(cursor) || cursor < 0 || cursor > 2147483647)
    return c.json({ error: "cursor" }, 400);
  const bounds = after ? sql`AND m.id>${cursor}` : before ? sql`AND m.id<${cursor}` : sql.empty();
  return c.json(
    await queryMessages(c.get("user").id, sql`m.conversation_id=${id} ${bounds}`, Boolean(after)),
  );
});
chat.post("/conversations/:id/messages/:messageId", async (c) => {
  const conversationId = c.req.param("id");
  const id = Number(c.req.param("messageId"));
  const me = c.get("user").id;
  if (!v.is(messageId, id) || !(await isMember(conversationId, me))) return c.notFound();
  const parsed = v.safeParse(messageActionSchema, await c.req.json<unknown>().catch(() => null));
  if (!parsed.success) return c.json({ error: "invalid" }, 400);
  const input = parsed.output;
  const target = sql`m.id=${id} AND m.conversation_id=${conversationId} AND ${visibleMessage(me)}`;
  const personal = input.action === "delete" && input.scope === "me";
  let change: MessageChange;
  if (input.action === "edit") {
    const { rows } = await db.execute<{ editedAt: string }>(sql`
      UPDATE messages m SET body=${input.text},edited_at=clock_timestamp()
      WHERE ${target} AND m.sender_id=${me} AND m.attachment_id IS NULL AND m.body<>${input.text}
      RETURNING to_json(edited_at) AS "editedAt"`);
    if (!rows[0]) return c.notFound();
    change = { conversationId, id, action: "edit", text: input.text, editedAt: rows[0].editedAt };
  } else {
    if (personal) {
      const hidden = await db.execute(sql`
        INSERT INTO hidden_messages(message_id,user_id)
        SELECT m.id,${me} FROM messages m WHERE ${target}
        ON CONFLICT DO NOTHING`);
      if (!hidden.rowCount) return c.notFound();
    } else {
      const { rows } = await db.execute<{ attachmentId: string | null }>(sql`
        UPDATE messages m SET body='',deleted_at=now()
        WHERE ${target} AND m.sender_id=${me} RETURNING attachment_id AS "attachmentId"`);
      if (!rows[0]) return c.notFound();
      if (rows[0].attachmentId)
        void discardAttachment(rows[0].attachmentId).catch(() =>
          console.error("Storage cleanup failed"),
        );
    }
    change = { conversationId, id, action: "delete" };
  }
  const users = personal
    ? [me]
    : (
        await db.execute<{ user_id: string }>(sql`
    SELECT user_id FROM members WHERE conversation_id=${conversationId}
    AND user_id NOT IN (SELECT user_id FROM hidden_messages WHERE message_id=${id})`)
      ).rows.map((row) => row.user_id);
  changes.emit("changed", users, change);
  return c.json(change);
});
chat.post("/conversations/:id/read", async (c) => {
  const conversationId = c.req.param("id");
  const reader = c.get("user").id;
  if (!(await isMember(conversationId, reader))) return c.notFound();
  const input = v.safeParse(readSchema, await c.req.json<unknown>().catch(() => null));
  if (!input.success) return c.json({ error: "messages" }, 400);
  const { rows } = await db.execute<{ id: number; sender: string }>(sql`
    UPDATE messages m SET seen=true
    WHERE conversation_id=${conversationId} AND sender_id<>${reader}
      AND id IN ${input.output.messageIds} AND seen IS NOT TRUE AND ${visibleMessage(reader)}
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
        sql`SELECT 1 FROM messages m WHERE id=${input.replyId} AND conversation_id=${conversationId} AND ${visibleMessage(sender)}`,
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
    sender,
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
  // A quoted message may be hidden for just one participant.
  const deliveries = await Promise.all(
    users.map(async ({ user_id: user }) => {
      const [item] =
        input.replyId && user !== sender
          ? await queryMessages(user, sql`m.id=${message.id}`)
          : [message];
      return { user, item };
    }),
  );
  return { message, deliveries };
}
chat.get("/search", async (c) => {
  const q = c.req.query("q")?.trim();
  const room = c.req.query("conversationId");
  const before = Number(c.req.query("before") ?? 2147483647);
  if (!q || q.length > 100 || !Number.isSafeInteger(before) || (room && !v.is(uuidSchema, room)))
    return c.json({ error: "query" }, 400);
  const pattern = `%${normalize(q).replaceAll("!", "!!").replaceAll("%", "!%").replaceAll("_", "!_")}%`;
  const filter = room ? sql`AND m.conversation_id=${room}` : sql.empty();
  const hits = await queryMessages(
    c.get("user").id,
    sql`m.id<${before} ${filter} AND m.searchable LIKE ${pattern} ESCAPE '!'
 AND EXISTS (SELECT 1 FROM members a WHERE a.conversation_id=m.conversation_id AND a.user_id=${c.get("user").id})`,
  );
  return c.json(hits);
});
