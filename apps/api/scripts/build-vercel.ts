// Builds the Vercel deployment in Vercel's Build Output API format (https://vercel.com/docs/build-output-api/v3).
// Run by `pnpm vercel-build` (vercel.json's buildCommand) after the web app is built:
//
//   .vercel/output/static/           the built web app (apps/web/dist), served by Vercel's CDN
//   .vercel/output/functions/api.func  the API bundled into one file (src/vercel.ts), a Node.js Vercel Function
//   .vercel/output/config.json       routes (/api/* → the function, everything else → the web app) and the cron
//
// On production builds (VERCEL_ENV=production) it also applies database migrations, before the new version goes live.
import { build } from "esbuild";
import { existsSync } from "node:fs";
import { cp, mkdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../../../", import.meta.url));
const api = fileURLToPath(new URL("../", import.meta.url));
const webDist = join(root, "apps/web/dist");
const out = join(root, ".vercel/output");
const fn = join(out, "functions/api.func");

/** Frankfurt, next to the Neon database (AWS eu-central-1). Keep the two in the same region. */
const REGION = "fra1";
/** Vercel's free (Hobby) plan allows cron jobs at most once a day. Lazy expiry covers the rest (docs/TRADE_RULES.md). */
const EXPIRY_CRON = "0 4 * * *";

if (!existsSync(join(webDist, "index.html"))) throw new Error("apps/web/dist is missing: run `pnpm build` first");
await rm(out, { recursive: true, force: true });

// 1. The web app.
await cp(webDist, join(out, "static"), { recursive: true });

// 2. The API as one ES module. Dependencies are bundled in, so the function needs no node_modules.
//    The banner gives CommonJS dependencies (fastify, pino...) the `require` and `__dirname` they expect.
await build({
  entryPoints: [join(api, "src/vercel.ts")],
  outfile: join(fn, "index.js"),
  bundle: true,
  platform: "node",
  format: "esm",
  target: `node${process.versions.node.split(".")[0]}`,
  define: { "process.env.NODE_ENV": '"production"' },
  banner: {
    js: [
      'import { createRequire as __carteRequire } from "node:module";',
      'import { fileURLToPath as __carteToPath } from "node:url";',
      'import { dirname as __carteDirname } from "node:path";',
      "const require = __carteRequire(import.meta.url);",
      "const __filename = __carteToPath(import.meta.url);",
      "const __dirname = __carteDirname(__filename);",
    ].join("\n"),
  },
  legalComments: "none",
  logLevel: "warning",
});
await writeFile(join(fn, "package.json"), JSON.stringify({ type: "module" }));
await writeFile(
  join(fn, ".vc-config.json"),
  JSON.stringify(
    {
      // The Node.js version that built this, so the bundle runs on what it was built for.
      runtime: `nodejs${process.versions.node.split(".")[0]}.x`,
      handler: "index.js",
      launcherType: "Nodejs",
      shouldAddHelpers: false,
      regions: [REGION],
    },
    null,
    2,
  ),
);

// 3. Routing and the cron job.
await writeFile(
  join(out, "config.json"),
  JSON.stringify(
    {
      version: 3,
      routes: [
        // Vite puts a content hash in every file name under /assets, so they can be cached forever.
        { src: "^/assets/(.*)$", headers: { "cache-control": "public, max-age=31536000, immutable" }, continue: true },
        { src: "^/api(?:/.*)?$", dest: "/api" },
        { handle: "filesystem" },
        // Client-side routes (/inventory, /trades/...): the web app's router takes it from there.
        { src: "^/.*$", dest: "/index.html" },
      ],
      crons: [{ path: "/api/cron/expire-trades", schedule: EXPIRY_CRON }],
    },
    null,
    2,
  ),
);
console.log(`Vercel output written to ${out}`);

// 4. Migrations, only for production deployments (preview builds must never change the live database).
if (process.env.VERCEL_ENV === "production") {
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is not set for Production (Vercel → Settings → Environment Variables)");
  const { config } = await import("../src/config");
  const { runMigrations } = await import("../src/db/migrate");
  await runMigrations(config.migrationDatabaseUrl);
  console.log("Migrations applied.");
} else {
  console.log(`Skipping migrations (VERCEL_ENV=${process.env.VERCEL_ENV ?? "unset"}; only production builds migrate).`);
}
