import { createHash, randomBytes } from "node:crypto";

import { sql } from "drizzle-orm";
import { config } from "./config.ts";
import { db } from "./services.ts";

export function digest(value: string) {
  return createHash("sha256").update(value).digest("hex");
}

export async function issueInvitation(email: string) {
  const token = randomBytes(32).toString("hex");
  const result = await db.execute<{
    expiresAt: string;
  }>(sql`INSERT INTO invitations (email,digest,expires_at)
 SELECT ${email},${digest(token)},now()+interval '24 hours' WHERE NOT EXISTS (SELECT 1 FROM users WHERE email=${email})
 ON CONFLICT (email) DO UPDATE SET digest=excluded.digest,expires_at=excluded.expires_at RETURNING to_json(expires_at) AS "expiresAt"`);
  const row = result.rows[0];
  return row
    ? {
        email,
        link: `${config.APP_ORIGIN}/invite/${token}`,
        expiresAt: row.expiresAt,
      }
    : null;
}
