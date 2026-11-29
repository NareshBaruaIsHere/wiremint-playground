/**
 * Frontend session client for M07.3 hosted session authentication.
 * - Preserves local development default session when connecting to localhost/127.0.0.1 without REQUIRE_SESSION.
 * - Automatically initializes and reuses HttpOnly signed session cookies for hosted backends.
 * - Deduplicates concurrent initialization calls via a single-flight promise lock.
 */

const inflightSessionInit = new Map<string, Promise<string | null>>();

export function normalizeBaseUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (trimmed === "" || trimmed === "/") return "";
  return trimmed.replace(/\/+$/, "");
}

export function isLocalBackendUrl(baseUrl: string): boolean {
  try {
    const effectiveUrl =
      baseUrl.trim() ||
      (typeof window !== "undefined" && window.location ? window.location.origin : "");
    if (!effectiveUrl) return false;
    const parsed = new URL(effectiveUrl);
    const host = parsed.hostname.toLowerCase();
    return host === "127.0.0.1" || host === "localhost" || host === "[::1]" || host === "::1";
  } catch {
    return false;
  }
}

async function runEnsureSession(baseUrl: string, forceCreate: boolean): Promise<string | null> {
  const base = normalizeBaseUrl(baseUrl);

  if (!forceCreate) {
    const currentRes = await fetch(`${base}/_server/sessions/current`, {
      method: "GET",
      credentials: "include",
    });

    if (currentRes.ok) {
      const data = (await currentRes.json()) as {
        sessionId?: string;
        isLocalDefault?: boolean;
      };
      if (data.sessionId && !data.isLocalDefault) {
        return data.sessionId;
      }
      if (data.isLocalDefault) {
        return null;
      }
    } else if (currentRes.status !== 401) {
      throw new Error(`Session check failed (HTTP ${currentRes.status})`);
    }
  }

  const createRes = await fetch(`${base}/_server/sessions`, {
    method: "POST",
    credentials: "include",
  });

  if (!createRes.ok) {
    let detail = "";
    try {
      const errJson = (await createRes.json()) as { message?: string; error?: string };
      detail = errJson.message || errJson.error || "";
    } catch {
      // ignore non-json body
    }
    throw new Error(
      `Failed to initialize hosted session (HTTP ${createRes.status})${detail ? `: ${detail}` : ""}`
    );
  }

  const created = (await createRes.json()) as { sessionId?: string };
  if (!created.sessionId) {
    throw new Error("Session initialization succeeded without returning a sessionId");
  }
  return created.sessionId;
}

/**
 * Ensures an active hosted session exists, preventing duplicate concurrent creations.
 */
export function ensureHostedSession(baseUrl: string, forceCreate = false): Promise<string | null> {
  const key = `${normalizeBaseUrl(baseUrl)}::${forceCreate ? "force" : "auto"}`;
  const existing = inflightSessionInit.get(key);
  if (existing) {
    return existing;
  }

  const promise = runEnsureSession(baseUrl, forceCreate).finally(() => {
    inflightSessionInit.delete(key);
  });

  inflightSessionInit.set(key, promise);
  return promise;
}

/**
 * Credentialed fetch wrapper that transparently handles expired/missing hosted sessions
 * by initializing a fresh session once and retrying.
 */
export async function sessionFetch(
  baseUrl: string,
  input: string,
  init: RequestInit = {}
): Promise<Response> {
  const mergedInit: RequestInit = {
    ...init,
    credentials: "include",
  };

  const res = await fetch(input, mergedInit);
  if (res.status !== 401) {
    return res;
  }

  // Clone response to inspect error code without consuming caller's stream if non-session 401
  try {
    const errBody = (await res.clone().json()) as { error?: string };
    const sessionErrors = new Set([
      "SessionRequired",
      "SessionExpired",
      "UnknownSession",
      "InvalidSessionToken",
      "SessionAuthRequired",
    ]);
    if (errBody?.error && sessionErrors.has(errBody.error)) {
      await ensureHostedSession(baseUrl, true);
      return fetch(input, mergedInit);
    }
  } catch {
    // non-JSON 401; return original response
  }

  return res;
}
