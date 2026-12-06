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

let activeRefreshPromise: Promise<string | null> | null = null;
let cachedSessionTokens: { access_token: string; refresh_token: string } | null = null;

export function setAuthSessionCache(
  session: { access_token: string; refresh_token: string } | null
): void {
  cachedSessionTokens = session
    ? { access_token: session.access_token, refresh_token: session.refresh_token }
    : null;
}

async function refreshAccessTokenOnce(refreshToken: string): Promise<string | null> {
  if (activeRefreshPromise) {
    return activeRefreshPromise;
  }

  activeRefreshPromise = (async () => {
    try {
      const { data: refreshData, error: refreshErr } =
        await supabase.auth.refreshSession();
      if (!refreshErr && refreshData.session?.access_token) {
        return refreshData.session.access_token;
      }

      // Fallback to server proxy refresh if phone DNS blocks supabase.co
      const base = env.EXPO_PUBLIC_API_BASE_URL.replace(/\/$/, "");
      const proxyResp = await fetch(`${base}/api/auth/refresh`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ refreshToken }),
      });

      if (proxyResp.ok) {
        const proxyJson = (await proxyResp.json()) as {
          session: { access_token: string; refresh_token: string };
        };
        setAuthSessionCache(proxyJson.session);
        await supabase.auth.setSession(proxyJson.session);
        return proxyJson.session.access_token;
      }
    } catch {
      // refresh failed
    }

    // Clear stale local session immediately without requiring network to supabase.co
    setAuthSessionCache(null);
    await supabase.auth.signOut({ scope: "local" }).catch(() => {});
    return null;
  })().finally(() => {
    activeRefreshPromise = null;
  });

  return activeRefreshPromise;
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

  // Get current Supabase JWT token (prefer in-memory cache to avoid SecureStore race right after login)
  let token = cachedSessionTokens?.access_token;
  let refreshToken = cachedSessionTokens?.refresh_token;
  if (!token) {
    const {
      data: { session },
    } = await supabase.auth.getSession();
    token = session?.access_token;
    refreshToken = session?.refresh_token;
  }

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
  let authRefreshed = false;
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
        // Handle expired token automatically once per request (deduplicated across parallel calls)
        if (
          response.status === 401 &&
          !authRefreshed &&
          !path.startsWith("/api/auth/") &&
          refreshToken
        ) {
          authRefreshed = true;
          const newToken = await refreshAccessTokenOnce(refreshToken);
          if (newToken) {
            headers.Authorization = `Bearer ${newToken}`;
            attempt--;
            continue;
          }
        } else if (response.status === 401 && !path.startsWith("/api/auth/") && token) {
          setAuthSessionCache(null);
          await supabase.auth.signOut({ scope: "local" }).catch(() => {});
        }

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

      if (err instanceof ApiError && err.statusCode === 401) {
        log.warn(`[apiFetch] Unauthorized on ${url}: ${err.message}`);
        throw err;
      }

      log.error(`[apiFetch] Request to ${url} failed:`, err);

      if (err instanceof ApiError) {
        throw err;
      }

      const errMsgLower = err instanceof Error ? err.message.toLowerCase() : "";
      const isAbort =
        (err as { name?: string })?.name === "AbortError" ||
        errMsgLower.includes("canceled") ||
        errMsgLower.includes("aborted");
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
