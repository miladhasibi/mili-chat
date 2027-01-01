import * as v from "valibot";

export const usernameSchema = v.pipe(
  v.string(),
  v.trim(),
  v.toLowerCase(),
  v.regex(/^[0-9_a-z]{3,32}$/u),
);

export const emailSchema = v.pipe(
  v.string(),
  v.trim(),
  v.toLowerCase(),
  v.email(),
  v.maxLength(254),
);
export const credentialsSchema = v.object({
  email: emailSchema,
  password: v.pipe(v.string(), v.minLength(8), v.maxLength(128)),
});
export const inviteSchema = v.object({
  ...credentialsSchema.entries,
  name: usernameSchema,
  token: v.pipe(v.string(), v.length(64)),
});
export interface Profile {
  id: string;
  name: string;
}
