import { describe, expect, it } from "vitest";
import { directDatabaseUrl, normalizeDatabaseUrl } from "../src/db/client";

describe("directDatabaseUrl", () => {
  it.each([
    ["postgres://u:p@ep-cool-name-123-pooler.eu-central-1.aws.neon.tech/db?sslmode=require", "postgres://u:p@ep-cool-name-123.eu-central-1.aws.neon.tech/db?sslmode=require"],
    ["postgres://u:p@ep-cool-name-123.eu-central-1.aws.neon.tech/db", "postgres://u:p@ep-cool-name-123.eu-central-1.aws.neon.tech/db"],
    ["postgres://u:p@localhost:5432/db", "postgres://u:p@localhost:5432/db"],
  ])("%s", (input, expected) => {
    expect(directDatabaseUrl(input)).toBe(expected);
  });
});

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
