import { mediaSettingsSchema, type MediaSettings, type Limits } from "@mili/shared";
import { sql } from "drizzle-orm";
import * as v from "valibot";
import { config } from "./config.ts";
import { db } from "./services.ts";

type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];
const mb = 1024 * 1024;
export const defaults: MediaSettings = {
  imageMB: config.MAX_IMAGE_MB,
  videoMB: config.MAX_VIDEO_MB,
  voiceSeconds: config.MAX_VOICE_SECONDS,
  userMB: 0,
  totalMB: 0,
};

export async function readSettings(tx?: Transaction) {
  const { rows } = await (tx ?? db).execute<{ settings: unknown }>(
    sql`SELECT settings FROM media_settings WHERE singleton ${tx ? sql`FOR UPDATE` : sql.empty()}`,
  );
  return v.parse(mediaSettingsSchema, rows[0]?.settings ?? defaults);
}

export function fileLimits(settings: MediaSettings): Limits {
  return {
    image: settings.imageMB * mb,
    video: settings.videoMB * mb,
    voice: Math.max(mb, settings.voiceSeconds * 65536),
    voiceSeconds: settings.voiceSeconds,
  };
}

export class QuotaError extends Error {}

// Serialize quota checks with the attachment insert, without holding a lock during S3 I/O.
export async function checkQuota(tx: Transaction, owner: string, bytes: number) {
  const { totalMB, userMB } = await readSettings(tx);
  if (!totalMB && !userMB) return;
  const { rows } = await tx.execute<{ total: string; personal: string }>(sql`
    SELECT coalesce(sum(bytes), 0) AS total,
      coalesce(sum(bytes) FILTER (WHERE owner_id=${owner}), 0) AS personal
    FROM attachments ${totalMB ? sql.empty() : sql`WHERE owner_id=${owner}`}`);
  const used = rows[0];
  if (
    !used ||
    (totalMB && Number(used.total) + bytes > totalMB * mb) ||
    (userMB && Number(used.personal) + bytes > userMB * mb)
  )
    throw new QuotaError();
}
