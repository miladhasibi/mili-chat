import * as v from "valibot";
import { expect, it } from "vite-plus/test";
import {
  usernameSchema,
  normalize,
  mediaSettingsSchema,
  userActionSchema,
  pageSize,
  readSchema,
  messageActionSchema,
} from "./index.ts";

it("normalize account handles without exposing email addresses", () => {
  expect(v.parse(usernameSchema, "  Ali_12 ")).toBe("ali_12");
  expect(v.safeParse(usernameSchema, "me@example.com").success).toBe(false);
});

it("matches Persian and Arabic variants in searches", () => {
  expect(normalize("كتاب كوچيك")).toBe("کتاب کوچیک");
});

it("limits read receipts to one page of valid message ids", () => {
  const ids = Array.from({ length: pageSize }, (_, i) => i + 1);
  expect(v.is(readSchema, { messageIds: ids })).toBe(true);
  for (const messageIds of [[], [0], [1.5], ["1"], [2147483648], [...ids, 42]])
    expect(v.is(readSchema, { messageIds })).toBe(false);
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

it("requires a deletion scope and applies the same text limits to edits and sends", () => {
  expect(v.parse(messageActionSchema, { action: "edit", text: "  متن  " })).toEqual({
    action: "edit",
    text: "متن",
  });
  for (const scope of ["me", "everyone"])
    expect(v.is(messageActionSchema, { action: "delete", scope })).toBe(true);
  for (const invalid of [
    { action: "delete" },
    { action: "delete", scope: "other" },
    { action: "edit", text: "  " },
    { action: "edit", text: "a".repeat(4001) },
    { action: "edit", text: "hi", senderId: "other" },
  ])
    expect(v.is(messageActionSchema, invalid)).toBe(false);
});
