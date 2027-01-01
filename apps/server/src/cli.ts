import { randomBytes } from "node:crypto";
import { emailSchema } from "@mili/shared";
import { hashPassword } from "better-auth/crypto";
import { sql } from "drizzle-orm";
import * as v from "valibot";
import { adminAuth } from "./auth.ts";
import { issueInvitation } from "./invites.ts";
import { db } from "./services.ts";

function fail(message: string) {
  process.stderr.write(`${message}\n`);
  process.exitCode = 1;
}

async function run() {
  const command = process.argv[2];
  const parsed = v.safeParse(emailSchema, process.argv[3]);
  const manage = command === "create-admin" || command === "reset-admin";
  if ((!manage && command !== "invite") || process.argv.length !== 4 || !parsed.success) {
    return fail(
      `Provide one valid email. Usage: pnpm run ${manage ? command : "create-invite"} user@example.com`,
    );
  }
  const email = parsed.output;
  if (!manage) {
    const invitation = await issueInvitation(email);
    if (!invitation) return fail("Account already exists.");
    process.stdout.write(`${invitation.link}\n`);
    return;
  }
  const password = randomBytes(24).toString("base64url");
  if (command === "create-admin") {
    const existing = await db.execute(sql`SELECT 1 FROM admin_users WHERE email=${email}`);
    if (existing.rowCount) return fail("Administrator already exists.");
    await adminAuth.api.signUpEmail({ body: { email, password, name: email } });
  } else {
    const hash = await hashPassword(password);
    const changed = await db.transaction(async (tx) => {
      const account = await tx.execute<{
        user_id: string;
      }>(sql`UPDATE admin_accounts SET password=${hash}, updated_at=now()
        WHERE user_id=(SELECT id FROM admin_users WHERE email=${email}) AND provider_id='credential' RETURNING user_id`);
      const owner = account.rows[0];
      if (!owner) return false;
      await tx.execute(sql`DELETE FROM admin_sessions WHERE user_id=${owner.user_id}`);
      return true;
    });
    if (!changed) return fail("Administrator not found.");
  }
  process.stdout.write(`${password}\n`);
}
try {
  await run();
} finally {
  await db.$client.end();
}
