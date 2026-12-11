import type { FastifyInstance, FastifyRequest } from "fastify";
import { AppError } from "./errors";
import { findSessionUser, SESSION_COOKIE } from "../modules/auth/sessions";

export interface AuthUser {
  id: string;
  email: string;
  displayName: string;
  bio: string;
}

declare module "fastify" {
  interface FastifyRequest {
    user: AuthUser | null;
  }
}

/** Loads the session user (if any) onto req.user for every request. */
export function registerAuthHook(app: FastifyInstance) {
  app.decorateRequest("user", null);
  app.addHook("onRequest", async (req) => {
    const token = req.cookies[SESSION_COOKIE];
    req.user = token ? await findSessionUser(app.db, token) : null;
  });
}

/** Call at the top of a handler that needs a logged-in user. */
export function requireUser(req: FastifyRequest): AuthUser {
  if (!req.user) throw new AppError(401, "UNAUTHENTICATED", "Please log in");
  return req.user;
}
