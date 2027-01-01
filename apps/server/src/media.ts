import { voice, validVisual } from "./voice.ts";
import { randomUUID } from "node:crypto";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createReadStream, createWriteStream } from "node:fs";
import { mkdtemp, rm, stat } from "node:fs/promises";
import { Writable } from "node:stream";
import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand } from "@aws-sdk/client-s3";
import { uuidSchema } from "@mili/shared";
import { sql } from "drizzle-orm";
import { fileTypeFromFile } from "file-type";
import { Hono } from "hono";
import * as v from "valibot";
import type { Env } from "./auth.ts";
import { bucket } from "./config.ts";
import { readSettings, fileLimits, checkQuota, QuotaError } from "./limits.ts";
import { db, storage } from "./services.ts";
import { isMember, visibleMessage } from "./membership.ts";
import { parseRange } from "./range.ts";

export const media = new Hono<Env>();
const images = new Set(["image/jpeg", "image/webp", "image/png", "image/gif"]);
const videos = new Set(["video/mp4", "video/webm"]);
const remove = (id: string) => storage.send(new DeleteObjectCommand({ Bucket: bucket, Key: id }));

async function validate(path: string, kind: string, maxSeconds: number) {
  const type = await fileTypeFromFile(path);
  if (kind === "voice" && type) return voice(path, type.mime, maxSeconds);
  const allowed = kind === "image" ? images : videos;
  if (!type || !allowed.has(type.mime) || !(await validVisual(path, type.mime))) return null;
  return { path, mime: type.mime };
}

async function persist(path: string, mime: string, room: string, owner: string) {
  const id = randomUUID();
  const bytes = (await stat(path)).size;
  await storage.send(
    new PutObjectCommand({
      Bucket: bucket,
      Key: id,
      Body: createReadStream(path),
      ContentLength: bytes,
      ContentType: mime,
    }),
  );
  try {
    await db.transaction(async (tx) => {
      await checkQuota(tx, owner, bytes);
      await tx.execute(
        sql`INSERT INTO attachments(id,owner_id,conversation_id,mime,bytes) VALUES(${id},${owner},${room},${mime},${bytes})`,
      );
    });
  } catch (error) {
    await remove(id);
    throw error;
  }
  return { id, mime };
}
media.get("/limits", async (c) => c.json(fileLimits(await readSettings())));
media.post("/:room", async (c) => {
  const room = c.req.param("room");
  const owner = c.get("user").id;
  if (!(await isMember(room, owner))) return c.notFound();
  const kind = c.req.query("kind");
  const input = c.req.raw.body;
  if (!input || !v.is(v.picklist(["image", "video", "voice"]), kind))
    return c.json({ error: "invalid" }, 400);
  const limits = fileLimits(await readSettings());
  const max = limits[kind];
  if (Number(c.req.header("content-length")) > max) {
    // The request body is still in flight. Do not reuse this HTTP/1 connection.
    c.header("Connection", "close");
    return c.json({ error: "size" }, 413);
  }
  const dir = await mkdtemp(join(tmpdir(), "mili-"));
  try {
    const path = join(dir, "input");
    let size = 0;
    const meter = new TransformStream<Uint8Array, Uint8Array>({
      transform(chunk, controller) {
        size += chunk.byteLength;
        if (size > max) throw new RangeError("size");
        controller.enqueue(chunk);
      },
    });
    await input.pipeThrough(meter).pipeTo(Writable.toWeb(createWriteStream(path)));
    const checked = await validate(path, kind, limits.voiceSeconds);
    if (!checked) return c.json({ error: "format" }, 415);
    return c.json(await persist(checked.path, checked.mime, room, owner), 201);
  } catch (error) {
    if (error instanceof QuotaError) return c.json({ error: "quota" }, 409);
    if (error instanceof RangeError) return c.json({ error: "size" }, 413);
    console.error("Upload failed", error instanceof Error ? error.name : "unknown");
    return c.json({ error: "upload" }, 500);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
media.get("/:id", async (c) => {
  const id = c.req.param("id");
  if (!v.is(uuidSchema, id)) return c.notFound();
  const { rows } = await db.execute<{
    mime: string;
    bytes: string;
  }>(sql`SELECT a.mime,a.bytes FROM attachments a
 JOIN messages m ON m.attachment_id=a.id JOIN members b ON b.conversation_id=m.conversation_id
 WHERE a.id=${id} AND b.user_id=${c.get("user").id} AND ${visibleMessage(c.get("user").id)}`);
  const file = rows[0];
  if (!file) return c.notFound();
  const size = Number(file.bytes);
  const range = parseRange(c.req.header("range"), size);
  if (range === null) {
    c.header("Content-Range", `bytes */${size}`);
    return c.body(null, 416);
  }
  const result = await storage.send(
    new GetObjectCommand({
      Bucket: bucket,
      Key: id,
      Range: range ? `bytes=${range.start}-${range.end}` : undefined,
    }),
  );
  if (!result.Body) return c.notFound();
  c.header("Accept-Ranges", "bytes");
  c.header("Content-Type", file.mime);
  c.header("Content-Length", String(range ? range.end - range.start + 1 : size));
  if (range) c.header("Content-Range", `bytes ${range.start}-${range.end}/${size}`);
  return c.body(result.Body.transformToWebStream(), range ? 206 : 200);
});

export async function discardAttachment(id: string) {
  await db.transaction(async (tx) => {
    await tx.execute(
      sql`UPDATE messages SET attachment_id=NULL WHERE attachment_id=${id} AND deleted_at IS NOT NULL`,
    );
    const deleted = await tx.execute(
      sql`DELETE FROM attachments WHERE id=${id} AND NOT EXISTS(SELECT 1 FROM messages WHERE attachment_id=${id})`,
    );
    if (deleted.rowCount) await remove(id);
  });
}

async function cleanup() {
  const { rows } = await db.execute<{ id: string }>(
    sql`SELECT a.id FROM attachments a LEFT JOIN messages m ON m.attachment_id=a.id
        WHERE m.deleted_at IS NOT NULL OR (m.id IS NULL AND a.created_at<now()-interval '24 hours') LIMIT 100`,
  );
  await Promise.all(rows.map(({ id }) => discardAttachment(id)));
}
export function scheduleCleanup() {
  const run = () => void cleanup().catch(() => console.error("Storage cleanup failed"));
  run();
  setInterval(run, 3600000).unref();
}
