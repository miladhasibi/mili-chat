import { env } from "node:process";
import * as v from "valibot";

const positive = (fallback: string) =>
  v.pipe(
    v.optional(v.string(), fallback),
    v.toNumber(),
    v.integer(),
    v.minValue(1),
    v.maxValue(10000),
  );
const schema = v.object({
  APP_ORIGIN: v.pipe(
    v.string(),
    v.url(),
    v.check((value) => {
      const url = new URL(value);
      return (
        url.origin === value &&
        (url.protocol === "https:" ||
          (url.protocol === "http:" && ["localhost", "127.0.0.1"].includes(url.hostname)))
      );
    }),
  ),
  BETTER_AUTH_SECRET: v.pipe(v.string(), v.minLength(32)),
  POSTGRES_PASSWORD: v.pipe(v.string(), v.minLength(8)),
  RUSTFS_ACCESS_KEY: v.pipe(v.string(), v.minLength(3)),
  RUSTFS_SECRET_KEY: v.pipe(v.string(), v.minLength(8)),
  PGHOST: v.optional(v.string(), "postgres"),
  STORAGE_ENDPOINT: v.optional(v.pipe(v.string(), v.url()), "http://rustfs:9000"),
  SMTP_HOST: v.optional(v.string(), ""),
  SMTP_PORT: v.pipe(
    v.optional(v.string(), "587"),
    v.toNumber(),
    v.integer(),
    v.minValue(1),
    v.maxValue(65535),
  ),
  SMTP_FROM: v.optional(v.union([v.literal(""), v.pipe(v.string(), v.email())]), ""),
  SMTP_USER: v.optional(v.string(), ""),
  SMTP_PASSWORD: v.optional(v.string(), ""),
  MAX_IMAGE_MB: positive("10"),
  MAX_VIDEO_MB: positive("100"),
  MAX_VOICE_SECONDS: positive("300"),
});
const parsed = v.safeParse(schema, env);
if (!parsed.success)
  throw new Error(`Invalid environment: ${parsed.issues.map((i) => i.path?.[0]?.key).join(", ")}`);
export const config = parsed.output;
export const bucket = "mili-private";
