// Photo uploads (Vercel Blob tickets, or files stored on the server) and the image URLs items accept.
import { createHmac } from "node:crypto";
import { MAX_UPLOAD_BYTES } from "@tradecards/shared";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { buildApp } from "../src/app";
import { createDb } from "../src/db/client";
import { blobUploadTicket, parseBlobToken, TICKET_MINUTES } from "../src/modules/uploads/blob";
import { TEST_DB_URL } from "./global-setup";
import { setupTestApp } from "./helpers";

// The smallest valid headers of each format.
const PNG = Buffer.from("89504e470d0a1a0a0000000d49484452", "hex");
const JPEG = Buffer.from("ffd8ffe000104a464946", "hex");

/** Logs in an existing test user (helpers' users all have password123) and returns their session cookie. */
async function loginCookie(target: typeof app, name: string) {
  const [row] = await raw`SELECT email FROM users WHERE display_name = ${name} ORDER BY created_at DESC LIMIT 1`;
  const res = await target.inject({ method: "POST", url: "/api/auth/login", payload: { email: row!.email, password: "password123" } });
  return { tc_session: res.cookies.find((c) => c.name === "tc_session")!.value };
}

/** A made-up read-write token in Vercel's format (store "teststore1"). Signing is local, so no network is needed. */
const BLOB_TOKEN = "vercel_blob_rw_teststore1_s3cretS3cretS3cret";
const { app, user, raw } = await setupTestApp({ blobToken: BLOB_TOKEN });

/** Opens a client token (`vercel_blob_client_<store>_<base64 of "<hmac>.<base64 payload>">`). */
function openClientToken(token: string) {
  const m = /^vercel_blob_client_([^_]+)_(.+)$/.exec(token);
  if (!m) throw new Error(`not a client token: ${token}`);
  const [hmac, payload] = Buffer.from(m[2]!, "base64").toString().split(".");
  return { store: m[1], hmac, payload: payload!, rules: JSON.parse(Buffer.from(payload!, "base64").toString()) };
}

describe("Vercel Blob tickets", () => {
  it("checks the token's shape", () => {
    expect(parseBlobToken(undefined)).toBeNull();
    expect(parseBlobToken(` ${BLOB_TOKEN} `)).toBe(BLOB_TOKEN);
    expect(() => parseBlobToken("cloudinary://1:2@x")).toThrow(/BLOB_READ_WRITE_TOKEN/);
  });

  it("binds the token to one path in the user's folder, one format, the size limit and 10 minutes", async () => {
    const now = 1_700_000_000_000;
    const t = await blobUploadTicket(BLOB_TOKEN, "user-1", "image/webp", now);
    expect(t.pathname).toMatch(/^items\/user-1\/[a-f0-9]{32}\.webp$/);
    const token = openClientToken(t.clientToken);
    expect(token.store).toBe("teststore1");
    expect(token.rules).toMatchObject({
      pathname: t.pathname,
      allowedContentTypes: ["image/webp"],
      maximumSizeInBytes: MAX_UPLOAD_BYTES,
      validUntil: now + TICKET_MINUTES * 60_000,
      addRandomSuffix: false,
      allowOverwrite: false,
    });
    // Signed with the read-write token, which itself never appears in the ticket.
    expect(token.hmac).toBe(createHmac("sha256", BLOB_TOKEN).update(token.payload).digest("hex"));
    expect(JSON.stringify(t)).not.toContain("s3cret");
  });

  it("gives every upload its own path", async () => {
    const a = await blobUploadTicket(BLOB_TOKEN, "user-1", "image/jpeg");
    const b = await blobUploadTicket(BLOB_TOKEN, "user-1", "image/jpeg");
    expect(a.pathname).not.toBe(b.pathname);
  });
});

describe("POST /api/uploads/sign", () => {
  it("needs a login", async () => {
    const res = await app.inject({ method: "POST", url: "/api/uploads/sign", payload: { contentType: "image/jpeg" } });
    expect(res.statusCode).toBe(401);
  });

  it("gives a logged-in user a ticket for their own folder", async () => {
    const alice = await user("alice");
    const res = await alice.call("POST", "/uploads/sign", { contentType: "image/jpeg" });
    expect(res.status).toBe(200);
    expect(res.body.pathname).toMatch(new RegExp(`^items/${alice.id}/[a-f0-9]{32}\\.jpg$`));
    expect(openClientToken(res.body.clientToken).rules.pathname).toBe(res.body.pathname);
  });

  it.each([undefined, { contentType: "image/svg+xml" }, { contentType: "text/html" }])("refuses %j", async (payload) => {
    const alice = await user("alice");
    expect((await alice.call("POST", "/uploads/sign", payload)).status).toBe(400);
  });

  it("reports Blob mode, and refuses files sent to the server", async () => {
    expect((await app.inject({ method: "GET", url: "/api/uploads/status" })).json()).toEqual({ mode: "blob" });
    const alice = await user("alice");
    const session = await loginCookie(app, alice.name);
    const res = await app.inject({ method: "POST", url: "/api/uploads/file", headers: { "content-type": "image/png" }, payload: PNG, cookies: session });
    expect(res.statusCode).toBe(409);
  });
});

describe("item image URLs", () => {
  it("accepts uploaded, pasted and bundled demo photos", async () => {
    const alice = await user("alice");
    const imageUrls = ["https://teststore1.public.blob.vercel-storage.com/items/u/x.jpg", "http://example.com/a.png", "/seed/denim-jacket.jpg", `/api/files/${"a".repeat(32)}.webp`];
    const id = await alice.item({ imageUrls });
    const res = await alice.call("GET", `/items/${id}`);
    expect(res.body.imageUrls).toEqual(imageUrls);
  });

  it.each(["javascript:alert(1)", "data:image/png;base64,AAAA", "/etc/passwd", "/seed/../x.jpg", "ftp://example.com/a.jpg", "/api/files/../../.env", "/api/files/abc.svg"])("rejects %s", async (bad) => {
    const alice = await user("alice");
    const res = await alice.call("POST", "/items", { name: "x", category: "cards", condition: "GOOD", imageUrls: [bad] });
    expect(res.status).toBe(400);
  });

  it("caps an item at 5 photos", async () => {
    const alice = await user("alice");
    const imageUrls = Array.from({ length: 6 }, (_, i) => `https://example.com/${i}.jpg`);
    const res = await alice.call("POST", "/items", { name: "x", category: "cards", condition: "GOOD", imageUrls });
    expect(res.status).toBe(400);
  });
});

describe("without Vercel Blob: photos stored on the server", () => {
  let bare: Awaited<ReturnType<typeof buildApp>>;
  let dir: string;
  let end: () => Promise<void>;
  let session: Record<string, string>;
  const upload = (payload: Buffer, type = "image/png", cookies = session) =>
    bare.inject({ method: "POST", url: "/api/uploads/file", headers: { "content-type": type }, payload, cookies });

  beforeAll(async () => {
    dir = await mkdtemp(join(tmpdir(), "carte-uploads-"));
    const { db, client } = createDb(TEST_DB_URL);
    bare = await buildApp({ db, uploadDir: dir });
    end = async () => {
      await bare.close();
      await client.end();
      await rm(dir, { recursive: true, force: true });
    };
  });
  afterAll(() => end());
  beforeEach(async () => {
    const reg = await bare.inject({
      method: "POST",
      url: "/api/auth/register",
      payload: { email: `bare-${Date.now()}-${Math.random()}@test.dev`, password: "password123", displayName: "Bare" },
    });
    session = { tc_session: reg.cookies.find((c) => c.name === "tc_session")!.value };
  });

  it("reports local mode and refuses to hand out Blob tickets", async () => {
    expect((await bare.inject({ method: "GET", url: "/api/uploads/status" })).json()).toEqual({ mode: "local" });
    const res = await bare.inject({ method: "POST", url: "/api/uploads/sign", payload: { contentType: "image/png" }, cookies: session });
    expect(res.statusCode).toBe(409);
  });

  it("stores a photo and serves it back byte for byte", async () => {
    const res = await upload(PNG);
    expect(res.statusCode).toBe(201);
    const url = res.json().url as string;
    expect(url).toMatch(/^\/api\/files\/[a-f0-9]{32}\.png$/);
    const file = await bare.inject({ method: "GET", url });
    expect(file.statusCode).toBe(200);
    expect(file.headers["content-type"]).toBe("image/png");
    expect(file.rawPayload.equals(PNG)).toBe(true);
    // and it's a valid item photo
    const item = await bare.inject({
      method: "POST",
      url: "/api/items",
      payload: { name: "x", category: "cards", condition: "GOOD", imageUrls: [url] },
      cookies: session,
    });
    expect(item.statusCode).toBe(201);
  });

  it("goes by the file's real format, not the declared one", async () => {
    const res = await upload(JPEG, "image/png");
    expect(res.json().url).toMatch(/\.jpg$/);
    const fake = await upload(Buffer.from("<svg onload=alert(1)>"), "image/png");
    expect(fake.statusCode).toBe(400);
    expect(fake.json().error).toBe("NOT_AN_IMAGE");
  });

  it("needs a login and refuses files over the limit", async () => {
    expect((await upload(PNG, "image/png", {})).statusCode).toBe(401);
    const big = Buffer.concat([PNG, Buffer.alloc(MAX_UPLOAD_BYTES)]);
    expect((await upload(big)).statusCode).toBe(413);
  });

  it("only serves its own file names", async () => {
    for (const url of ["/api/files/..%2F..%2Fpackage.json", "/api/files/notes.txt", `/api/files/${"b".repeat(32)}.png`]) {
      expect((await bare.inject({ method: "GET", url })).statusCode).toBe(404);
    }
  });
});
