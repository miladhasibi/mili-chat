import { uuidSchema } from "@mili/shared";
import { sql, type SQL } from "drizzle-orm";
import * as v from "valibot";
import { db } from "./services.ts";

// Callers also restrict the conversation to rooms the viewer belongs to.
export function visibleMessage(viewer: string | SQL, row = sql`m`) {
  return sql`${row}.deleted_at IS NULL AND NOT EXISTS (
    SELECT 1 FROM hidden_messages h WHERE h.message_id=${row}.id AND h.user_id=${viewer}
  )`;
}

export async function isMember(id: string, user: string) {
  if (!v.is(uuidSchema, id)) return false;
  return (
    (await db.execute(sql`SELECT 1 FROM members WHERE conversation_id=${id} AND user_id=${user}`))
      .rowCount === 1
  );
}
