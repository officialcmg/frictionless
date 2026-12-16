import type { FastifyRequest } from "fastify";
import { z } from "zod";

export class HttpError extends Error {
  readonly status: number;
  readonly code: string;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export type RequireUser = (request: FastifyRequest) => Promise<string>;

/** Checks a request body. Our own messages reach the person; anything else gets a plain fallback. */
export function parse<T extends z.ZodType>(schema: T, value: unknown, fallback?: string): z.infer<T> {
  const result = schema.safeParse(value ?? {});
  if (result.success) return result.data;
  throw new HttpError(400, "bad_request", fallback ?? result.error.issues[0]?.message ?? "That request wasn't valid.");
}

export const notFound = () => new HttpError(404, "not_found", "We couldn't find that.");

const uuid = z.uuid();
export const isId = (value: string) => uuid.safeParse(value).success;

/** Reads IDs from the address. Anything that isn't an ID is simply not found. */
export function ids<K extends string>(request: FastifyRequest, ...names: K[]): Record<K, string> {
  const params = request.params as Record<string, string>;
  for (const name of names) if (!isId(params[name] ?? "")) throw notFound();
  return params as Record<K, string>;
}
