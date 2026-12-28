// Serves .vercel/output roughly the way Vercel does, to try a Vercel build locally or in CI:
//   pnpm vercel-build && pnpm --filter @tradecards/api serve:vercel     (PORT, default 3000; DATABASE_URL etc. from the env)
// /api/* goes to the bundled function, existing files are served from static/, anything else gets index.html.
// It doesn't apply config.json's headers. Not for production use.
import { createReadStream, existsSync, statSync } from "node:fs";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { extname, join, normalize, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const out = fileURLToPath(new URL("../../../.vercel/output/", import.meta.url));
const staticRoot = join(out, "static");
const fnFile = join(out, "functions/api.func/index.js");
if (!existsSync(fnFile)) throw new Error("No Vercel build found: run `pnpm vercel-build` first");

const { default: handler } = (await import(pathToFileURL(fnFile).href)) as {
  default: (req: IncomingMessage, res: ServerResponse) => Promise<void>;
};

const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript",
  ".css": "text/css",
  ".svg": "image/svg+xml",
  ".jpg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".json": "application/json",
  ".md": "text/markdown; charset=utf-8",
};

const port = Number(process.env.PORT ?? 3000);
createServer((req, res) => {
  const path = decodeURIComponent(new URL(req.url ?? "/", "http://localhost").pathname);
  if (/^\/api(\/|$)/.test(path)) return void handler(req, res);
  let file = normalize(join(staticRoot, path));
  if (!file.startsWith(staticRoot + sep) || !existsSync(file) || !statSync(file).isFile()) file = join(staticRoot, "index.html");
  res.writeHead(200, { "content-type": TYPES[extname(file)] ?? "application/octet-stream" });
  createReadStream(file).pipe(res);
}).listen(port, () => console.log(`Serving the Vercel build on http://localhost:${port}`));
