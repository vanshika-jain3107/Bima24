import { supabase } from "./supabase";
import { env } from "../config/env";
import { log } from "./logger";

export interface ApiRequestOptions extends RequestInit {
  timeoutMs?: number;
  retries?: number;
  idempotent?: boolean;
}

export class ApiError extends Error {
  public readonly code: string;
  public readonly statusCode: number;
  public readonly details?: unknown;

  constructor(message: string, code = "NETWORK_ERROR", statusCode = 0, details?: unknown) {
    super(message);
    this.name = "ApiError";
    this.code = code;
    this.statusCode = statusCode;
    this.details = details;
  }
}

async function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function apiFetch<T>(
  path: string,
  options: ApiRequestOptions = {}
): Promise<T> {
  const {
    timeoutMs = 20000,
    retries = 2,
    idempotent = false,
    headers: customHeaders,
    ...fetchOpts
  } = options;

  const url = `${env.EXPO_PUBLIC_API_BASE_URL.replace(/\/$/, "")}${path.startsWith("/") ? path : `/${path}`}`;

  // Get current Supabase JWT token
  const { data: { session } } = await supabase.auth.getSession();
  const token = session?.access_token;

  const headers: Record<string, string> = {
    Accept: "application/json",
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(fetchOpts.body && !(fetchOpts.body instanceof FormData)
      ? { "Content-Type": "application/json" }
      : {}),
    ...((customHeaders as Record<string, string>) || {}),
  };

  const isIdempotentMethod =
    fetchOpts.method === undefined ||
    fetchOpts.method === "GET" ||
    fetchOpts.method === "HEAD" ||
    fetchOpts.method === "PUT" ||
    fetchOpts.method === "DELETE" ||
    idempotent;

  let attempt = 0;
  const maxAttempts = isIdempotentMethod ? retries + 1 : 1;

  while (attempt < maxAttempts) {
    attempt++;
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

    try {
      log.info(`[apiFetch] ${fetchOpts.method || "GET"} ${url}`);
      const response = await fetch(url, {
        ...fetchOpts,
        headers,
        signal: controller.signal,
      });

      clearTimeout(timeoutId);

      const contentType = response.headers.get("content-type");
      const isJson = contentType && contentType.includes("application/json");

      if (!response.ok) {
        let errCode = "HTTP_ERROR";
        let errMsg = `Request failed with status ${response.status}`;
        let details: unknown = undefined;

        if (isJson) {
          try {
            const body = await response.json();
            if (body && body.error) {
              errCode = body.error.code || errCode;
              errMsg = body.error.message || errMsg;
              details = body.error.details;
            }
          } catch {
            // ignore json parse error
          }
        }

        // Retry 5xx errors if idempotent
        if (response.status >= 500 && attempt < maxAttempts) {
          log.warn(`API 5xx, retrying attempt ${attempt}...`);
          await wait(500 * Math.pow(2, attempt - 1));
          continue;
        }

        throw new ApiError(errMsg, errCode, response.status, details);
      }

      if (isJson) {
        return (await response.json()) as T;
      }
      return (await response.text()) as unknown as T;
    } catch (err: unknown) {
      clearTimeout(timeoutId);

      log.error(`[apiFetch] Request to ${url} failed:`, err);

      if (err instanceof ApiError) {
        throw err;
      }

      const isAbort = (err as { name?: string })?.name === "AbortError";
      const message = isAbort
        ? "Network timeout. Request took too long."
        : "Network connection error.";

      if (attempt < maxAttempts) {
        log.warn(`Network failure, retrying attempt ${attempt}...`);
        await wait(500 * Math.pow(2, attempt - 1));
        continue;
      }

      throw new ApiError(message, isAbort ? "TIMEOUT" : "NETWORK_ERROR", 0, err);
    }
  }

  throw new ApiError("Maximum retry attempts reached", "NETWORK_ERROR");
}
