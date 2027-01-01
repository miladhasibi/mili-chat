import { randomBytes } from "node:crypto";
import { emailSchema } from "@mili/shared";
import { sql } from "drizzle-orm";
import * as v from "valibot";
import { digest } from "./invites.ts";
import { config } from "./config.ts";
import { db } from "./services.ts";

async function run() {
  const email = v.safeParse(emailSchema, process.argv[3]);
  if (process.argv[2] !== "invite" || process.argv.length !== 4 || !email.success) {
    process.stderr.write(
      "Provide one valid email. Usage: pnpm run create-invite user@example.com\n",
    );
    process.exitCode = 1;
    return;
  }
  const token = randomBytes(32).toString("hex");
  const result = await db.execute(sql`INSERT INTO invitations (email,digest,expires_at)
 SELECT ${email.output},${digest(token)},now()+interval '24 hours' WHERE NOT EXISTS (SELECT 1 FROM users WHERE email=${email.output})
 ON CONFLICT (email) DO UPDATE SET digest=excluded.digest,expires_at=excluded.expires_at RETURNING email`);
  if (!result.rowCount) {
    process.stderr.write("Account already exists.\n");
    process.exitCode = 1;
    return;
  }
  process.stdout.write(`${config.APP_ORIGIN}/invite/${token}\n`);
}
try {
  await run();
} finally {
  await db.$client.end();
}
