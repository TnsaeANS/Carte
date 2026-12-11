import type { z } from "zod";
import { AppError } from "./errors";

export function parse<T extends z.ZodTypeAny>(schema: T, data: unknown): z.infer<T> {
  const result = schema.safeParse(data);
  if (!result.success) {
    const issue = result.error.issues[0];
    const path = issue?.path.join(".");
    throw new AppError(400, "VALIDATION_ERROR", path ? `${path}: ${issue?.message}` : (issue?.message ?? "Invalid input"));
  }
  return result.data;
}
