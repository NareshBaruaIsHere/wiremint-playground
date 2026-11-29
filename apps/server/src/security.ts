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
