import { uuidSchema } from "@mili/shared";
import { sql } from "drizzle-orm";
import * as v from "valibot";
import { db } from "./services.ts";

export async function isMember(id: string, user: string) {
  if (!v.is(uuidSchema, id)) return false;
  return (
    (await db.execute(sql`SELECT 1 FROM members WHERE conversation_id=${id} AND user_id=${user}`))
      .rowCount === 1
  );
}
