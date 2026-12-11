import type { ItemFailure } from "@tradecards/shared";

/** Throw this from services; the error handler turns it into a JSON response. */
export class AppError extends Error {
  constructor(
    public statusCode: number,
    public code: string,
    message: string,
    public failures?: ItemFailure[],
  ) {
    super(message);
  }
}

export const notFound = (what = "Resource") => new AppError(404, "NOT_FOUND", `${what} not found`);
export const forbidden = (message = "You can't do that") => new AppError(403, "FORBIDDEN", message);
export const badRequest = (message: string, code = "BAD_REQUEST") => new AppError(400, code, message);
export const conflict = (code: string, message: string, failures?: ItemFailure[]) =>
  new AppError(409, code, message, failures);
