import type { FastifyRequest } from "fastify";
import { HttpError } from "./http.ts";

/** Counts in memory, which is enough for one API process. Returns false once `key` has used up its allowance. */
export function createLimiter(now: () => number = Date.now) {
  const windows = new Map<string, { count: number; ends: number }>();
  return function allow(key: string, most: number, seconds: number): boolean {
    const time = now();
    if (windows.size > 50_000) for (const [name, w] of windows) if (w.ends <= time) windows.delete(name);
    const current = windows.get(key);
    if (!current || current.ends <= time) { windows.set(key, { count: 1, ends: time + seconds * 1000 }); return true; }
    current.count += 1;
    return current.count <= most;
  };
}

/**
 * The visitor's address, as passed on by the website. Someone calling the API directly could invent one,
 * so this slows abuse down but is never used to decide who someone is.
 */
export const visitor = (request: FastifyRequest): string => String(request.headers["x-forwarded-for"] ?? request.ip).split(",")[0]!.trim().slice(0, 64);

export const tooMany = () => new HttpError(429, "slow_down", "That's a lot of requests. Wait a minute, then try again.");

/** Runs at most `most` jobs at once, and the rest in order. */
export function createQueue(most: number) {
  let running = 0;
  const waiting: (() => void)[] = [];
  return async function queued<T>(work: () => Promise<T>): Promise<T> {
    if (running >= most) await new Promise<void>((go) => waiting.push(go));
    else running += 1;
    try { return await work(); } finally {
      const next = waiting.shift();
      if (next) next(); else running -= 1;
    }
  };
}
