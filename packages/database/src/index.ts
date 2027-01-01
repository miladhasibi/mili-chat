import { drizzle } from "drizzle-orm/node-postgres";
import { sql } from "drizzle-orm";
import { Pool } from "pg";

export function connect(host: string, password: string) {
  const pool = new Pool({
    host,
    password,
    user: "mili",
    database: "mili",
    connectionTimeoutMillis: 5000,
  });
  pool.on("error", (error) => console.error("Idle database connection closed", error.name));
  return drizzle(pool);
}

export type Database = ReturnType<typeof connect>;
const migrations: string[] = [
  "CREATE EXTENSION IF NOT EXISTS pg_trgm",
  `CREATE TABLE users (
 id text PRIMARY KEY, name text NOT NULL UNIQUE, email text NOT NULL UNIQUE, email_verified boolean NOT NULL DEFAULT false, image text, created_at timestamptz NOT NULL, updated_at timestamptz NOT NULL
);
CREATE TABLE sessions (
 id text PRIMARY KEY, user_id text NOT NULL REFERENCES users ON DELETE CASCADE, token text NOT NULL UNIQUE, expires_at timestamptz NOT NULL, ip_address text, user_agent text, created_at timestamptz NOT NULL, updated_at timestamptz NOT NULL
);
CREATE INDEX session_owner ON sessions(user_id);
CREATE TABLE accounts (
 id text PRIMARY KEY, user_id text NOT NULL REFERENCES users ON DELETE CASCADE, provider_id text NOT NULL, account_id text NOT NULL, password text, scope text, access_token text, refresh_token text, id_token text, access_token_expires_at timestamptz, refresh_token_expires_at timestamptz, created_at timestamptz NOT NULL, updated_at timestamptz NOT NULL, UNIQUE(provider_id,account_id)
);
CREATE INDEX account_owner ON accounts(user_id);
CREATE TABLE verifications (id text PRIMARY KEY, identifier text NOT NULL, value text NOT NULL, expires_at timestamptz NOT NULL, created_at timestamptz NOT NULL, updated_at timestamptz NOT NULL);
CREATE TABLE invitations (email text PRIMARY KEY, digest text UNIQUE NOT NULL, expires_at timestamptz NOT NULL);
`,
  `CREATE TABLE conversations (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 pair text UNIQUE,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE members (
 conversation_id uuid REFERENCES conversations ON DELETE CASCADE,
 user_id text REFERENCES users ON DELETE CASCADE,
 PRIMARY KEY(conversation_id,user_id)
);
CREATE INDEX member_list ON members(user_id);
CREATE TABLE messages (
 id serial PRIMARY KEY, client_id uuid NOT NULL, conversation_id uuid NOT NULL, sender_id text NOT NULL,
 body text NOT NULL CHECK (char_length(body) <= 4000), sent_at timestamptz NOT NULL DEFAULT now(),
 FOREIGN KEY (conversation_id,sender_id) REFERENCES members(conversation_id,user_id),
 UNIQUE(sender_id, client_id)
);
CREATE INDEX timeline ON messages(conversation_id,id DESC);
`,
  `ALTER TABLE messages ADD COLUMN reply_id integer REFERENCES messages(id);
ALTER TABLE messages ADD COLUMN searchable text GENERATED ALWAYS AS (lower(translate(body,'يك','یک'))) STORED;
CREATE INDEX message_search ON messages USING gin(searchable gin_trgm_ops);
`,
  `CREATE TABLE attachments (
 id uuid PRIMARY KEY, owner_id text NOT NULL, conversation_id uuid NOT NULL, mime text NOT NULL,
 bytes bigint NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
 FOREIGN KEY (conversation_id,owner_id) REFERENCES members(conversation_id,user_id)
);
ALTER TABLE messages ADD COLUMN attachment_id uuid UNIQUE REFERENCES attachments(id);
CREATE INDEX unclaimed_files ON attachments(created_at);
`,
  `CREATE TABLE admin_users (LIKE users INCLUDING ALL);
CREATE TABLE admin_accounts (LIKE accounts INCLUDING ALL);
ALTER TABLE admin_accounts ADD FOREIGN KEY (user_id) REFERENCES admin_users ON DELETE CASCADE;
CREATE TABLE admin_sessions (LIKE sessions INCLUDING ALL);
ALTER TABLE admin_sessions ADD FOREIGN KEY (user_id) REFERENCES admin_users ON DELETE CASCADE;
CREATE TABLE admin_verifications (LIKE verifications INCLUDING ALL);
ALTER TABLE users ADD COLUMN banned boolean NOT NULL DEFAULT false;
CREATE INDEX attachments_owner ON attachments(owner_id);
CREATE TABLE media_settings (singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton), settings jsonb);
INSERT INTO media_settings DEFAULT VALUES;
`,
  // A legacy message has no receipt. Only new messages start out unread.
  `ALTER TABLE messages ADD COLUMN seen boolean;
ALTER TABLE messages ALTER COLUMN seen SET DEFAULT false;
CREATE INDEX unread_messages ON messages(conversation_id,sender_id,id) WHERE seen=false;
`,
  // Keep the row for replies and idempotent sends, even after erasing its contents.
  `ALTER TABLE messages ADD COLUMN edited_at timestamptz, ADD COLUMN deleted_at timestamptz;
CREATE TABLE hidden_messages (
 message_id integer REFERENCES messages ON DELETE CASCADE,
 user_id text REFERENCES users ON DELETE CASCADE,
 PRIMARY KEY(message_id,user_id)
);
CREATE INDEX users_by_registration ON users(created_at DESC,id DESC);
`,
  `CREATE TABLE push_keys (
 singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),
 public_key text NOT NULL, private_key text NOT NULL
);
CREATE TABLE push_subscriptions (
 session_id text PRIMARY KEY REFERENCES sessions ON DELETE CASCADE,
 endpoint text UNIQUE NOT NULL, p256dh text NOT NULL, auth text NOT NULL
);
`,
];

export async function migrate(db: Database) {
  await db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(190305)`);
    await tx.execute(
      sql`CREATE TABLE IF NOT EXISTS migrations (id integer primary key, applied_at timestamptz not null default now())`,
    );
    const done = await tx.execute<{ id: number }>(sql`select id from migrations`);
    const applied = new Set(done.rows.map((r) => r.id));
    /* oxlint-disable no-await-in-loop -- Schema changes must run in order inside this transaction. */
    for (const [id, statement] of migrations.entries()) {
      if (!applied.has(id)) {
        await tx.execute(sql.raw(statement));
        await tx.execute(sql`insert into migrations(id) values (${id})`);
      }
    }
  });
}
export { schema, adminSchema } from "./auth-tables.ts";
