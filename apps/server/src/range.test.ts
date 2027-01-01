import { it, expect } from "vite-plus/test";
import { parseRange } from "./range.ts";

it("limits media ranges and rejects invalid requests", () => {
  expect(parseRange("bytes=0-9", 5)).toEqual({ start: 0, end: 4 });
  expect(parseRange("bytes=-2", 5)).toEqual({ start: 3, end: 4 });
  expect(parseRange("bytes=5-", 5)).toBeNull();
  expect(parseRange("bytes=4-1", 5)).toBeNull();
  expect(parseRange("bytes=0-1,3-4", 5)).toBeNull();
});
