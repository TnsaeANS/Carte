import { loginSchema, registerSchema } from "@tradecards/shared";
import { eq } from "drizzle-orm";
import type { FastifyInstance, FastifyReply } from "fastify";
import { config } from "../../config";
import { users } from "../../db/schema";
import { AppError } from "../../lib/errors";
import { parse } from "../../lib/validate";
import { hashPassword, verifyPassword } from "./password";
import { createSession, deleteSession, SESSION_COOKIE } from "./sessions";

function setSessionCookie(reply: FastifyReply, token: string, expires: Date) {
  reply.setCookie(SESSION_COOKIE, token, {
    path: "/",
    httpOnly: true,
    sameSite: "lax",
    secure: config.isProduction,
    expires,
  });
}

export async function authRoutes(app: FastifyInstance) {
  const { db } = app;

  app.post("/auth/register", async (req, reply) => {
    const input = parse(registerSchema, req.body);
    const existing = await db.query.users.findFirst({ where: eq(users.email, input.email) });
    if (existing) throw new AppError(409, "EMAIL_TAKEN", "An account with that email already exists");
    const [user] = await db
      .insert(users)
      .values({ email: input.email, displayName: input.displayName, passwordHash: await hashPassword(input.password) })
      .returning({ id: users.id, email: users.email, displayName: users.displayName, bio: users.bio });
    const session = await createSession(db, user!.id);
    setSessionCookie(reply, session.token, session.expiresAt);
    return reply.code(201).send(user);
  });

  app.post("/auth/login", async (req, reply) => {
    const input = parse(loginSchema, req.body);
    const user = await db.query.users.findFirst({ where: eq(users.email, input.email) });
    if (!user || !(await verifyPassword(input.password, user.passwordHash))) {
      throw new AppError(401, "INVALID_CREDENTIALS", "Wrong email or password");
    }
    const session = await createSession(db, user.id);
    setSessionCookie(reply, session.token, session.expiresAt);
    return { id: user.id, email: user.email, displayName: user.displayName, bio: user.bio };
  });

  app.post("/auth/logout", async (req, reply) => {
    const token = req.cookies[SESSION_COOKIE];
    if (token) await deleteSession(db, token);
    reply.clearCookie(SESSION_COOKIE, { path: "/" });
    return { ok: true };
  });
}
