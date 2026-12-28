// Photo uploads (signed Cloudinary tickets) and the image URLs items accept.
import { createHash } from "node:crypto";
import { MAX_UPLOAD_BYTES } from "@tradecards/shared";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { buildApp } from "../src/app";
import { createDb } from "../src/db/client";
import { parseCloudinaryUrl, signParams, uploadTicket } from "../src/modules/uploads/cloudinary";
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

const cloudinary = { cloudName: "demo-cloud", apiKey: "123456", apiSecret: "s3cret" };
const { app, user, raw } = await setupTestApp({ cloudinary });

describe("Cloudinary signing", () => {
  it("parses the CLOUDINARY_URL from the dashboard", () => {
    expect(parseCloudinaryUrl("cloudinary://123456:s3cret@demo-cloud")).toEqual(cloudinary);
    expect(parseCloudinaryUrl(undefined)).toBeNull();
    expect(() => parseCloudinaryUrl("https://example.com")).toThrow(/CLOUDINARY_URL/);
  });

  it("signs sorted params followed by the secret (Cloudinary's documented example)", () => {
    // From https://cloudinary.com/documentation/authentication_signatures
    const expected = createHash("sha1").update("eager=w_400,h_300,c_pad|w_260,h_200,c_crop&public_id=sample_image&timestamp=1315060510abcd").digest("hex");
    expect(signParams({ timestamp: "1315060510", public_id: "sample_image", eager: "w_400,h_300,c_pad|w_260,h_200,c_crop" }, "abcd")).toBe(expected);
    expect(expected).toBe("bfd09f95f331f558cbd1320e67aa8d488770583e");
  });

  it("puts every signed rule in the ticket, but never the secret", () => {
    const t = uploadTicket(cloudinary, "user-1", 1_700_000_000_000);
    expect(t.uploadUrl).toBe("https://api.cloudinary.com/v1_1/demo-cloud/image/upload");
    expect(t.fields.folder).toBe("carte/items/user-1");
    expect(t.fields.timestamp).toBe("1700000000");
    const { api_key, signature, ...signed } = t.fields;
    expect(api_key).toBe("123456");
    expect(signature).toBe(signParams(signed, "s3cret"));
    expect(JSON.stringify(t)).not.toContain("s3cret");
  });
});

describe("POST /api/uploads/sign", () => {
  it("needs a login", async () => {
    const res = await app.inject({ method: "POST", url: "/api/uploads/sign" });
    expect(res.statusCode).toBe(401);
  });

  it("gives a logged-in user a ticket for their own folder", async () => {
    const alice = await user("alice");
    const res = await alice.call("POST", "/uploads/sign");
    expect(res.status).toBe(200);
    expect(res.body.fields.folder).toBe(`carte/items/${alice.id}`);
    expect(res.body.fields.signature).toMatch(/^[0-9a-f]{40}$/);
  });

  it("reports Cloudinary mode, and refuses files sent to the server", async () => {
    expect((await app.inject({ method: "GET", url: "/api/uploads/status" })).json()).toEqual({ mode: "cloudinary" });
    const alice = await user("alice");
    const session = await loginCookie(app, alice.name);
    const res = await app.inject({ method: "POST", url: "/api/uploads/file", headers: { "content-type": "image/png" }, payload: PNG, cookies: session });
    expect(res.statusCode).toBe(409);
  });
});

describe("item image URLs", () => {
  it("accepts uploaded, pasted and bundled demo photos", async () => {
    const alice = await user("alice");
    const imageUrls = ["https://res.cloudinary.com/demo-cloud/image/upload/v1/carte/items/x.jpg", "http://example.com/a.png", "/seed/denim-jacket.jpg", `/api/files/${"a".repeat(32)}.webp`];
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

describe("without Cloudinary: photos stored on the server", () => {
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

  it("reports local mode and refuses to sign Cloudinary tickets", async () => {
    expect((await bare.inject({ method: "GET", url: "/api/uploads/status" })).json()).toEqual({ mode: "local" });
    const res = await bare.inject({ method: "POST", url: "/api/uploads/sign", cookies: session });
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
