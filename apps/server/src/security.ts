import crypto from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";

export const DEFAULT_ALLOWED_ORIGINS = [
  "http://localhost:5173",
  "http://127.0.0.1:5173",
  "http://localhost:4000",
  "http://127.0.0.1:4000",
  "http://localhost:3000",
  "http://127.0.0.1:3000",
];

export const DEFAULT_ALLOWED_HOSTS = ["localhost", "127.0.0.1", "[::1]"];

export class PayloadTooLargeError extends Error {
  constructor(message = "Payload exceeds maximum allowed limit (64KB)") {
    super(message);
    this.name = "PayloadTooLargeError";
  }
}

export class MalformedJsonError extends Error {
  constructor(message = "Malformed JSON in request body") {
    super(message);
    this.name = "MalformedJsonError";
  }
}

/**
 * Checks whether an incoming HTTP Origin header matches the allowed origins list.
 */
export function isOriginAllowed(
  origin: string | undefined,
  allowedOrigins: string[] = DEFAULT_ALLOWED_ORIGINS
): boolean {
  if (!origin || typeof origin !== "string") return false;
  try {
    const originUrl = new URL(origin);
    const originNormalized = originUrl.origin.toLowerCase();
    return allowedOrigins.some((allowed) => {
      try {
        const allowedUrl = new URL(allowed);
        return allowedUrl.origin.toLowerCase() === originNormalized;
      } catch {
        return allowed.toLowerCase() === originNormalized;
      }
    });
  } catch {
    return false;
  }
}

/**
 * Validates the Host header against allowed loopback/configured hosts to protect against DNS rebinding.
 */
export function isHostAllowed(
  hostHeader: string | undefined,
  allowedHosts: string[] = DEFAULT_ALLOWED_HOSTS
): boolean {
  if (!hostHeader || typeof hostHeader !== "string") return false;
  const trimmed = hostHeader.trim();
  // Strip port if present
  let hostname: string;
  if (trimmed.startsWith("[")) {
    // IPv6 host e.g. [::1]:4000
    hostname = trimmed.split("]")[0] + "]";
  } else {
    hostname = trimmed.split(":")[0];
  }

  const lower = hostname.toLowerCase();
  return allowedHosts.some((h) => h.toLowerCase() === lower);
}

/**
 * Enforces byte-based limits on JSON request bodies using Buffer byte length.
 * Rejects oversized requests with PayloadTooLargeError (HTTP 413)
 * Rejects malformed JSON with MalformedJsonError (HTTP 400)
 */
export function readJsonBody(req: IncomingMessage, maxBytes = 65536): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let receivedBytes = 0;
    let exceeded = false;

    req.on("data", (chunk: Buffer) => {
      if (exceeded) return;
      receivedBytes += chunk.length;
      if (receivedBytes > maxBytes) {
        exceeded = true;
        req.resume(); // drain stream to avoid client connection hung socket
        reject(
          new PayloadTooLargeError(
            `Payload exceeds maximum allowed limit (${maxBytes} bytes)`
          )
        );
        return;
      }
      chunks.push(chunk);
    });

    req.on("end", () => {
      if (exceeded) return;
      const raw = Buffer.concat(chunks).toString("utf8");
      if (!raw.trim()) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(new MalformedJsonError("Malformed JSON in request body"));
      }
    });

    req.on("error", (err) => {
      reject(err);
    });
  });
}

/**
 * Unified error response sender mapping security errors to appropriate HTTP status codes.
 */
export function sendErrorResponse(
  res: ServerResponse,
  err: unknown,
  defaultStatus = 400,
  defaultCode = "InvalidRequest"
): void {
  if (err instanceof PayloadTooLargeError) {
    res.writeHead(413, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ error: "PayloadTooLarge", message: err.message }));
    return;
  }
  if (err instanceof MalformedJsonError) {
    res.writeHead(400, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ error: "InvalidJson", message: err.message }));
    return;
  }
  const msg = err instanceof Error ? err.message : String(err);
  const isNotFound = msg.toLowerCase().includes("not found");
  const statusCode = isNotFound ? 404 : defaultStatus;
  const errorCode = isNotFound ? "NotFound" : defaultCode;
  res.writeHead(statusCode, { "Content-Type": "application/json" });
  res.end(JSON.stringify({ error: errorCode, message: msg }));
}

/**
 * Signs a session ID using HMAC-SHA256 so forged or tampered cookies are rejected.
 */
export function signSessionToken(sessionId: string, secret: string | Buffer): string {
  const sig = crypto.createHmac("sha256", secret).update(sessionId).digest("base64url");
  return `${sessionId}.${sig}`;
}

/**
 * Verifies a signed session token (`<sessionId>.<sig>`) using constant-time comparison.
 * Returns the verified sessionId, or null if malformed or forged.
 */
export function verifySessionToken(token: string | undefined, secret: string | Buffer): string | null {
  if (!token || typeof token !== "string") return null;
  const dotIdx = token.indexOf(".");
  if (dotIdx <= 0 || dotIdx === token.length - 1) return null;

  const sessionId = token.slice(0, dotIdx);
  const providedSig = token.slice(dotIdx + 1);
  if (!sessionId || !providedSig) return null;

  const expectedSig = crypto.createHmac("sha256", secret).update(sessionId).digest("base64url");
  const providedBuf = Buffer.from(providedSig, "utf8");
  const expectedBuf = Buffer.from(expectedSig, "utf8");

  if (providedBuf.length !== expectedBuf.length) {
    return null;
  }
  if (!crypto.timingSafeEqual(providedBuf, expectedBuf)) {
    return null;
  }
  return sessionId;
}

/**
 * Lightweight bounded in-memory fixed-window rate limiter keyed by session ID or client IP.
 */
export class RateLimiter {
  private buckets: Map<string, { count: number; resetAt: number }> = new Map();
  public readonly maxRequests: number;
  public readonly windowMs: number;
  public readonly maxBuckets: number;

  constructor(maxRequests = 20, windowMs = 60_000, maxBuckets = 10_000) {
    this.maxRequests = maxRequests;
    this.windowMs = windowMs;
    this.maxBuckets = maxBuckets;
  }

  private pruneExpired(now: number): void {
    for (const [k, v] of this.buckets.entries()) {
      if (now >= v.resetAt) {
        this.buckets.delete(k);
      }
    }
  }

  public bucketCount(): number {
    return this.buckets.size;
  }

  public check(key: string): { allowed: boolean; remaining: number; retryAfterSeconds: number } {
    const now = Date.now();
    const existing = this.buckets.get(key);

    if (!existing || now >= existing.resetAt) {
      if (existing) {
        this.buckets.delete(key);
      }
      if (this.buckets.size >= this.maxBuckets) {
        this.pruneExpired(now);
        // Evict oldest entry if still at capacity
        while (this.buckets.size >= this.maxBuckets) {
          const oldestKey = this.buckets.keys().next().value;
          if (oldestKey === undefined) break;
          this.buckets.delete(oldestKey);
        }
      }
      this.buckets.set(key, { count: 1, resetAt: now + this.windowMs });
      return {
        allowed: true,
        remaining: Math.max(0, this.maxRequests - 1),
        retryAfterSeconds: Math.ceil(this.windowMs / 1000),
      };
    }

    if (existing.count >= this.maxRequests) {
      return {
        allowed: false,
        remaining: 0,
        retryAfterSeconds: Math.max(1, Math.ceil((existing.resetAt - now) / 1000)),
      };
    }

    existing.count += 1;
    // Refresh insertion order for LRU eviction
    this.buckets.delete(key);
    this.buckets.set(key, existing);
    return {
      allowed: true,
      remaining: Math.max(0, this.maxRequests - existing.count),
      retryAfterSeconds: Math.max(1, Math.ceil((existing.resetAt - now) / 1000)),
    };
  }
}
