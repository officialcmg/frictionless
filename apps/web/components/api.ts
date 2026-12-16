import type { ErrorResponse } from "@frictionless/contracts";

export async function api<T>(path: string, body?: unknown): Promise<T> {
  const response = await fetch(`/api${path}`, {
    cache: "no-store",
    ...(body !== undefined && {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body),
    }),
  });
  const data: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error((data as ErrorResponse | null)?.error?.message ?? "We couldn't reach Frictionless. Please try again.");
  }
  return data as T;
}
