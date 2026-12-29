import { MAX_UPLOAD_BYTES, uploadSignSchema, type UploadStatus } from "@tradecards/shared";
import type { FastifyInstance } from "fastify";
import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { join } from "node:path";
import { requireUser } from "../../lib/auth-hook";
import { AppError, badRequest, notFound } from "../../lib/errors";
import { parse } from "../../lib/validate";
import { blobUploadTicket } from "./blob";
import { contentTypeOf, LOCAL_FILE_NAME, saveLocalImage, sniffImage } from "./local";

/**
 * Photo uploads. With Vercel Blob configured (`blobToken`) the browser uploads straight there with a ticket from
 * POST /uploads/sign; without it, the browser sends the file here (POST /uploads/file) and it's kept on disk in `localDir`.
 */
export function uploadRoutes(opts: { blobToken: string | null; localDir: string }) {
  const { blobToken, localDir } = opts;
  return async (app: FastifyInstance) => {
    app.get("/uploads/status", async (): Promise<UploadStatus> => ({ mode: blobToken ? "blob" : "local" }));

    app.post("/uploads/sign", async (req) => {
      const user = requireUser(req);
      if (!blobToken) throw new AppError(409, "UPLOADS_LOCAL", "This server stores photos itself. Send the file to /uploads/file.");
      const { contentType } = parse(uploadSignSchema, req.body);
      return blobUploadTicket(blobToken, user.id, contentType);
    });

    // The raw file is the request body (Content-Type: image/jpeg, image/png or image/webp).
    app.addContentTypeParser(["image/jpeg", "image/png", "image/webp"], { parseAs: "buffer", bodyLimit: MAX_UPLOAD_BYTES }, (_req, body, done) =>
      done(null, body),
    );
    app.post("/uploads/file", { bodyLimit: MAX_UPLOAD_BYTES }, async (req, reply) => {
      requireUser(req);
      if (blobToken) throw new AppError(409, "UPLOADS_BLOB", "This server stores photos on Vercel Blob. Ask /uploads/sign for a ticket.");
      const body = req.body;
      if (!Buffer.isBuffer(body) || body.length === 0) throw badRequest("Send the photo as the request body", "NOT_AN_IMAGE");
      const ext = sniffImage(body);
      if (!ext) throw badRequest("Only JPEG, PNG and WebP photos can be uploaded", "NOT_AN_IMAGE");
      return reply.code(201).send({ url: await saveLocalImage(localDir, body, ext) });
    });

    app.get("/files/:name", async (req, reply) => {
      const { name } = req.params as { name: string };
      if (!LOCAL_FILE_NAME.test(name)) throw notFound("File");
      const path = join(localDir, name);
      const info = await stat(path).catch(() => null);
      if (!info?.isFile()) throw notFound("File");
      return reply
        .header("Content-Type", contentTypeOf(name))
        .header("Content-Length", info.size)
        .header("Cache-Control", "public, max-age=31536000, immutable")
        .header("X-Content-Type-Options", "nosniff")
        .send(createReadStream(path));
    });
  };
}
