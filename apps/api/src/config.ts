export const config = {
  databaseUrl: process.env.DATABASE_URL ?? "postgres://postgres:postgres@localhost:5432/tradecards",
  port: Number(process.env.PORT ?? 3000),
  isProduction: process.env.NODE_ENV === "production",
  sessionDays: 30,
  /** How often the background job expires overdue trades. */
  expirySweepMs: 60_000,
};
