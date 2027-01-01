import * as v from "valibot";
import { expect, it } from "vite-plus/test";
import { usernameSchema, normalize, mediaSettingsSchema, userActionSchema } from "./index.ts";

it("normalize account handles without exposing email addresses", () => {
  expect(v.parse(usernameSchema, "  Ali_12 ")).toBe("ali_12");
  expect(v.safeParse(usernameSchema, "me@example.com").success).toBe(false);
});

it("matches Persian and Arabic variants in searches", () => {
  expect(normalize("كتاب كوچيك")).toBe("کتاب کوچیک");
});

it("validates file limits separately from optional aggregate quotas", () => {
  const values = { imageMB: 10, videoMB: 100, voiceSeconds: 30, userMB: 0, totalMB: 0 };
  expect(v.is(mediaSettingsSchema, values)).toBe(true);
  for (const invalid of [
    { imageMB: 0 },
    { videoMB: 1.2 },
    { voiceSeconds: 10001 },
    { userMB: -1 },
    { totalMB: "100" },
  ])
    expect(v.is(mediaSettingsSchema, { ...values, ...invalid })).toBe(false);
});

it("accepts only explicit chat account actions with valid fields", () => {
  expect(v.is(userActionSchema, { action: "password", password: "short" })).toBe(false);
  expect(v.is(userActionSchema, { action: "unban", role: "admin" })).toBe(false);
  expect(v.is(userActionSchema, { action: "disconnect" })).toBe(true);
});
