import * as v from "valibot";

export const usernameSchema = v.pipe(
  v.string(),
  v.trim(),
  v.toLowerCase(),
  v.regex(/^[0-9_a-z]{3,32}$/u),
);
