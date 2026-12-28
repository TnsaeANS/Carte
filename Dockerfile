# Single image: API serves the built web app. Pair with a managed Postgres (Neon). See docs/DEPLOY.md.
FROM node:22-slim
WORKDIR /app
ENV COREPACK_ENABLE_DOWNLOAD_PROMPT=0
RUN corepack enable
COPY . .
RUN pnpm install --frozen-lockfile && pnpm build
ENV NODE_ENV=production
# Render sets PORT itself; 3000 is the local default.
EXPOSE 3000
# Migrations run on boot (src/server.ts), so a deploy never starts on an old schema.
CMD ["pnpm", "start"]
