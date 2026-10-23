import type { z } from "zod";
import { badRequest } from "./errors.js";

/** Parse a request body/query with a zod schema; throws a 400 HttpError on failure. */
export function parse<S extends z.ZodTypeAny>(schema: S, data: unknown): z.infer<S> {
  const result = schema.safeParse(data);
  if (!result.success) {
    const msg = result.error.issues
      .map((i) => (i.path.length ? `${i.path.join(".")}: ${i.message}` : i.message))
      .join("; ");
    throw badRequest(msg);
  }
  return result.data;
}
