import type { ErrorResponse } from "@frictionless/contracts";

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

const OFFLINE = "We couldn't reach Frictionless. Check your connection and try again.";

export async function api<T>(path: string, body?: unknown, method = body === undefined ? "GET" : "POST"): Promise<T> {
  const file = body instanceof Blob;
  let response: globalThis.Response;
  try {
    response = await fetch(`/api${path}`, {
      method, cache: "no-store",
      ...(body !== undefined && { headers: { "content-type": file ? body.type : "application/json" }, body: file ? body : JSON.stringify(body) }),
    });
  } catch {
    throw new ApiError(0, "offline", OFFLINE);
  }
  const data: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const error = (data as ErrorResponse | null)?.error;
    throw new ApiError(response.status, error?.code ?? "offline", response.status === 413 ? "That image is larger than 4 MB." : error?.message ?? OFFLINE);
  }
  return data as T;
}

export const messageOf = (error: unknown) => (error instanceof Error ? error.message : "Something went wrong. Please try again.");
