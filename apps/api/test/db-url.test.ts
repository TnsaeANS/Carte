import { describe, expect, it } from "vitest";
import { normalizeDatabaseUrl } from "../src/db/client";

describe("normalizeDatabaseUrl", () => {
  it.each([
    ["postgres://u:p@h/db?sslmode=require&channel_binding=require", "postgres://u:p@h/db?sslmode=require"],
    ["postgres://u:p@h/db?channel_binding=require&sslmode=require", "postgres://u:p@h/db?sslmode=require"],
    ["postgres://u:p@h/db?channel_binding=require", "postgres://u:p@h/db"],
    ["postgres://u:p@h/db?sslmode=require", "postgres://u:p@h/db?sslmode=require"],
    ["postgres://u:p@localhost:5432/db", "postgres://u:p@localhost:5432/db"],
  ])("%s", (input, expected) => {
    expect(normalizeDatabaseUrl(input)).toBe(expected);
  });
});
