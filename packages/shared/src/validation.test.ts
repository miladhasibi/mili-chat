import * as v from "valibot";
import { expect, it } from "vite-plus/test";
import { usernameSchema, normalize } from "./index.ts";

it("normalize account handles without exposing email addresses", () => {
  expect(v.parse(usernameSchema, "  Ali_12 ")).toBe("ali_12");
  expect(v.safeParse(usernameSchema, "me@example.com").success).toBe(false);
});

it("matches Persian and Arabic variants in searches", () => {
  expect(normalize("كتاب كوچيك")).toBe("کتاب کوچیک");
});
