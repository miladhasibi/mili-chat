import { pgTable, text, timestamp, boolean } from "drizzle-orm/pg-core";

const date = (name: string) => timestamp(name, { withTimezone: true });
const base = () => ({
  id: text().primaryKey(),
  createdAt: date("created_at").notNull(),
  updatedAt: date("updated_at").notNull(),
});
function authTables(prefix: string) {
  const user = pgTable(`${prefix}users`, {
    ...base(),
    name: text().unique().notNull(),
    email: text().unique().notNull(),
    emailVerified: boolean("email_verified").notNull(),
    image: text(),
  });
  const owner = () =>
    text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" });
  const session = pgTable(`${prefix}sessions`, {
    ...base(),
    userId: owner(),
    token: text().notNull().unique(),
    expiresAt: date("expires_at").notNull(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
  });
  const account = pgTable(`${prefix}accounts`, {
    ...base(),
    userId: owner(),
    providerId: text("provider_id").notNull(),
    accountId: text("account_id").notNull(),
    password: text(),
    scope: text(),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: date("access_token_expires_at"),
    refreshTokenExpiresAt: date("refresh_token_expires_at"),
  });
  const verification = pgTable(`${prefix}verifications`, {
    ...base(),
    identifier: text().notNull(),
    value: text().notNull(),
    expiresAt: date("expires_at").notNull(),
  });
  return { user, session, account, verification };
}

export const schema = authTables("");
export const adminSchema = authTables("admin_");
