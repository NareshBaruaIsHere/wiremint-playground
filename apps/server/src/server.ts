import { createServer, type IncomingMessage, type ServerResponse, type Server } from "node:http";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { createPlaygroundWiremint } from "./wiremint.js";
import { parseAndValidateSimulation, extractUiState } from "./simulation.js";
import {
  CustomRouteRegistry,
  type CreateCustomRouteInput,
  type UpdateCustomRouteInput,
} from "./customRoutes.js";
import {
  CollectionRegistry,
  type CreateCollectionInput,
  type UpdateCollectionInput,
  type SaveRequestInput,
} from "./collections.js";
import {
  EnvironmentRegistry,
  type CreateEnvironmentInput,
  type UpdateEnvironmentInput,
  type ExtractVariableInput,
  interpolateEnvironmentVariables,
} from "./environments.js";
import type { WiremintInstance, RequestFilter } from "@nareshbarua/wiremint";
import {
  DEFAULT_ALLOWED_ORIGINS,
  DEFAULT_ALLOWED_HOSTS,
  PayloadTooLargeError,
  MalformedJsonError,
  isOriginAllowed,
  isHostAllowed,
  readJsonBody,
  sendErrorResponse,
  signSessionToken,
  verifySessionToken,
  RateLimiter,
} from "./security.js";
import {
  SessionRegistry,
  SessionLimitReachedError,
  isValidSessionId,
  type PlaygroundSession,
} from "./sessionRegistry.js";
import { deriveEncryptionKey, redactSecretValues } from "./cipher.js";

export * from "./security.js";
export * from "./sessionRegistry.js";
export * from "./cipher.js";

export interface ServerApp {
  server: Server;
  sessions: SessionRegistry;
  wiremint: WiremintInstance;
  customRoutes: CustomRouteRegistry;
  collections: CollectionRegistry;
  environments: EnvironmentRegistry;
  start(port?: number, host?: string): Promise<{ port: number; host: string }>;
  stop(): Promise<void>;
}

export interface ServerAppOptions {
  customRoutesStoragePath?: string;
  collectionsStoragePath?: string;
  environmentsStoragePath?: string;
  sessionsStorageDir?: string;
  sessionTtlMs?: number;
  cleanupIntervalMs?: number;
  maxSessions?: number;
  requireSession?: boolean;
  sessionSecret?: string;
  envEncryptionKey?: Buffer | string | null;
  cookieSecure?: boolean;
  sessionCreateRateLimit?: { maxRequests?: number; windowMs?: number };
  apiRateLimit?: { maxRequests?: number; windowMs?: number };
  mockApiRateLimit?: { maxRequests?: number; windowMs?: number };
  ipApiRateLimit?: { maxRequests?: number; windowMs?: number };
  ipMockApiRateLimit?: { maxRequests?: number; windowMs?: number };
  trustProxy?: boolean;
  allowedOrigins?: string[];
  allowedHosts?: string[];
  requestTimeoutMs?: number;
  headersTimeoutMs?: number;
  keepAliveTimeoutMs?: number;
  webDistDir?: string | null;
}

function extractCookieValue(cookieHeader: string | undefined, name: string): string | undefined {
  if (!cookieHeader) return undefined;
  const parts = cookieHeader.split(";");
  for (const part of parts) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    if (part.slice(0, idx).trim() === name) {
      try {
        return decodeURIComponent(part.slice(idx + 1).trim());
      } catch {
        return undefined;
      }
    }
  }
  return undefined;
}

function getClientIp(req: IncomingMessage, trustProxy: boolean): string {
  if (trustProxy) {
    const xff = req.headers["x-forwarded-for"];
    if (typeof xff === "string" && xff.trim()) {
      return xff.split(",")[0].trim();
    }
  }
  return req.socket.remoteAddress || "unknown";
}

function buildSessionCookie(
  value: string,
  options: { secure: boolean; maxAgeZero?: boolean }
): string {
  const parts = [
    `wiremint_session=${encodeURIComponent(value)}`,
    "HttpOnly",
    "SameSite=Lax",
    "Path=/",
  ];
  if (options.secure) {
    parts.push("Secure");
  }
  if (options.maxAgeZero) {
    parts.push("Max-Age=0");
  }
  return parts.join("; ");
}

function resolveDefaultDataDir(): string {
  const cwd = process.cwd();
  if (fs.existsSync(path.resolve(cwd, "pnpm-workspace.yaml"))) {
    return path.resolve(cwd, "data");
  }
  const parentRoot = path.resolve(cwd, "..");
  if (fs.existsSync(path.resolve(parentRoot, "pnpm-workspace.yaml"))) {
    return path.resolve(parentRoot, "data");
  }
  const grandParentRoot = path.resolve(cwd, "../..");
  if (fs.existsSync(path.resolve(grandParentRoot, "pnpm-workspace.yaml"))) {
    return path.resolve(grandParentRoot, "data");
  }
  return path.resolve(cwd, "data");
}

export const STATIC_MIME_TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".htm": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf",
  ".otf": "font/otf",
  ".eot": "application/vnd.ms-fontobject",
  ".txt": "text/plain; charset=utf-8",
  ".map": "application/json; charset=utf-8",
  ".xml": "application/xml; charset=utf-8",
  ".wasm": "application/wasm",
};

export function isBackendRoute(pathname: string): boolean {
  if (pathname === "/health" || pathname.startsWith("/health/")) return true;
  if (pathname === "/_server" || pathname.startsWith("/_server/")) return true;
  if (pathname === "/server" || pathname.startsWith("/server/")) return true;
  if (pathname === "/api" || pathname.startsWith("/api/")) return true;
  return false;
}

function resolveDefaultWebDistDir(): string {
  const cwd = process.cwd();
  const candidates = [
    path.resolve(cwd, "apps/web/dist"),
    path.resolve(cwd, "../web/dist"),
    path.resolve(cwd, "../../apps/web/dist"),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return path.resolve(cwd, "apps/web/dist");
}

async function serveStaticOrSpa(
  req: IncomingMessage,
  res: ServerResponse,
  url: URL,
  webDistDir: string | null | undefined
): Promise<void> {
  if (req.method !== "GET" && req.method !== "HEAD") {
    res.writeHead(405, { "Content-Type": "application/json" });
    res.end(
      JSON.stringify({
        error: "MethodNotAllowed",
        message: "Only GET and HEAD methods are supported for static assets",
      })
    );
    return;
  }

  let decodedPath: string;
  try {
    decodedPath = decodeURIComponent(url.pathname);
  } catch {
    res.writeHead(400, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ error: "BadRequest", message: "Malformed URI path" }));
    return;
  }

  if (decodedPath.includes("\0")) {
    res.writeHead(400, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ error: "BadRequest", message: "Null bytes not permitted" }));
    return;
  }

  if (!webDistDir) {
    res.writeHead(404, { "Content-Type": "application/json" });
    res.end(
      JSON.stringify({
        error: "NotFound",
        message: `Endpoint ${url.pathname} is not recognized.`,
      })
    );
    return;
  }

  const normalizedBaseDir = path.resolve(webDistDir);
  let realBaseDir: string;
  try {
    realBaseDir = await fs.promises.realpath(normalizedBaseDir);
  } catch {
    res.writeHead(503, { "Content-Type": "application/json" });
    res.end(
      JSON.stringify({
        error: "FrontendBuildNotFound",
        message:
          "Frontend build directory not found. Please run 'pnpm --filter @wiremint-playground/web build'.",
      })
    );
    return;
  }

  let relPath = decodedPath.replace(/^\/+/, "");
  if (!relPath) {
    relPath = "index.html";
  }

  const targetPath = path.resolve(normalizedBaseDir, relPath);
  if (targetPath !== normalizedBaseDir && !targetPath.startsWith(normalizedBaseDir + path.sep)) {
    res.writeHead(403, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ error: "Forbidden", message: "Path traversal rejected" }));
    return;
  }

  let stats: fs.Stats | null = null;
  let filePathToServe: string | null = null;

  try {
    const targetStats = await fs.promises.stat(targetPath);
    if (targetStats.isFile()) {
      stats = targetStats;
      filePathToServe = targetPath;
    } else if (targetStats.isDirectory()) {
      const indexPath = path.join(targetPath, "index.html");
      const indexStats = await fs.promises.stat(indexPath);
      if (indexStats.isFile()) {
        stats = indexStats;
        filePathToServe = indexPath;
      }
    }
  } catch {
    stats = null;
    filePathToServe = null;
  }

  if (!filePathToServe || !stats) {
    const hasExtension = path.extname(decodedPath).length > 0;
    if (hasExtension) {
      res.writeHead(404, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "NotFound", message: `File not found: ${decodedPath}` }));
      return;
    }

    const acceptHeader = req.headers.accept || "";
    const isHtmlNavigation =
      decodedPath === "/" ||
      decodedPath === "/index.html" ||
      acceptHeader.includes("text/html") ||
      req.headers["sec-fetch-dest"] === "document";

    if (!isHtmlNavigation) {
      res.writeHead(404, { "Content-Type": "application/json" });
      res.end(
        JSON.stringify({
          error: "Not Found",
          message: `Endpoint ${url.pathname} is not recognized. Try /health, /_server/collections, /_server/environments, or /api/health.`,
        })
      );
      return;
    }

    // SPA route fallback: serve root index.html
    const fallbackIndex = path.join(normalizedBaseDir, "index.html");
    try {
      const fallbackStats = await fs.promises.stat(fallbackIndex);
      if (fallbackStats.isFile()) {
        stats = fallbackStats;
        filePathToServe = fallbackIndex;
      } else {
        res.writeHead(503, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            error: "FrontendBuildNotFound",
            message:
              "Frontend index.html not found. Please run 'pnpm --filter @wiremint-playground/web build'.",
          })
        );
        return;
      }
    } catch {
      res.writeHead(503, { "Content-Type": "application/json" });
      res.end(
        JSON.stringify({
          error: "FrontendBuildNotFound",
          message:
            "Frontend index.html not found. Please run 'pnpm --filter @wiremint-playground/web build'.",
        })
      );
      return;
    }
  }

  // Symlink containment check: ensure the real file remains strictly inside realBaseDir
  try {
    const realFile = await fs.promises.realpath(filePathToServe);
    const isContained =
      realFile === realBaseDir ||
      realFile.startsWith(realBaseDir + path.sep);
    if (!isContained) {
      res.writeHead(403, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "Forbidden", message: "Symlink traversal rejected" }));
      return;
    }
  } catch {
    res.writeHead(404, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ error: "NotFound", message: "File not found" }));
    return;
  }

  const ext = path.extname(filePathToServe).toLowerCase();
  const contentType = STATIC_MIME_TYPES[ext] || "application/octet-stream";
  const isHtml = ext === ".html" || ext === ".htm";

  res.setHeader("Content-Type", contentType);
  res.setHeader("Content-Length", stats.size);
  res.setHeader("X-Content-Type-Options", "nosniff");

  if (isHtml) {
    res.setHeader("Cache-Control", "no-cache");
  } else if (decodedPath.startsWith("/assets/")) {
    res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
  } else {
    res.setHeader("Cache-Control", "public, max-age=3600");
  }

  if (req.method === "HEAD") {
    res.writeHead(200);
    res.end();
    return;
  }

  const stream = fs.createReadStream(filePathToServe);
  stream.on("error", () => {
    if (!res.headersSent) {
      res.writeHead(500, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "InternalError", message: "Failed to read file" }));
    }
  });
  res.writeHead(200);
  stream.pipe(res);
}


export function createPlaygroundServer(optionsOrRoutesPath?: string | ServerAppOptions): ServerApp {
  const options: ServerAppOptions =
    typeof optionsOrRoutesPath === "string"
      ? { customRoutesStoragePath: optionsOrRoutesPath }
      : optionsOrRoutesPath || {};

  const dataDir = resolveDefaultDataDir();
  const routesPath =
    options.customRoutesStoragePath !== undefined
      ? options.customRoutesStoragePath
      : path.resolve(dataDir, "custom-routes.json");
  const collectionsPath =
    options.collectionsStoragePath !== undefined
      ? options.collectionsStoragePath
      : path.resolve(dataDir, "collections.json");
  const envsPath =
    options.environmentsStoragePath !== undefined
      ? options.environmentsStoragePath
      : path.resolve(dataDir, "environments.json");

  const envOrigins = process.env.ALLOWED_ORIGINS
    ? process.env.ALLOWED_ORIGINS.split(",").map((s) => s.trim()).filter(Boolean)
    : [];
  const allowedOrigins = [
    ...DEFAULT_ALLOWED_ORIGINS,
    ...(options.allowedOrigins ?? []),
    ...envOrigins,
  ];

  const envHosts = process.env.ALLOWED_HOSTS
    ? process.env.ALLOWED_HOSTS.split(",").map((s) => s.trim()).filter(Boolean)
    : [];
  const allowedHosts = [
    ...DEFAULT_ALLOWED_HOSTS,
    ...(options.allowedHosts ?? []),
    ...envHosts,
  ];

  const resolvedSessionsDir =
    options.sessionsStorageDir !== undefined
      ? options.sessionsStorageDir
      : options.customRoutesStoragePath !== undefined
        ? options.customRoutesStoragePath
          ? path.join(path.dirname(options.customRoutesStoragePath), "sessions")
          : ""
        : path.resolve(dataDir, "sessions");

  const webDistDir =
    options.webDistDir !== undefined
      ? options.webDistDir
      : process.env.WEB_DIST_DIR ?? resolveDefaultWebDistDir();

const WEAK_SECRET_PATTERNS = new Set([
  "secret",
  "changeme",
  "password",
  "default",
  "wiremint",
  "test",
  "123456",
]);

function resolveServerSessionSecret(options: ServerAppOptions, isProduction: boolean): string {
  const configured = options.sessionSecret ?? process.env.SESSION_SECRET;
  if (isProduction) {
    if (!configured || typeof configured !== "string" || configured.trim().length < 32) {
      throw new Error(
        "SESSION_SECRET must be explicitly configured with at least 32 characters in production."
      );
    }
    const lower = configured.trim().toLowerCase();
    if (WEAK_SECRET_PATTERNS.has(lower) || /^(.)\1+$/.test(configured.trim())) {
      throw new Error("SESSION_SECRET is too weak for production use.");
    }
    return configured.trim();
  }

  if (configured && configured.trim().length > 0) {
    return configured.trim();
  }
  return crypto.randomBytes(32).toString("hex");
}

function resolveServerEncryptionKey(
  options: ServerAppOptions,
  keyDir: string | null,
  isProduction: boolean
): Buffer | null {
  if (options.envEncryptionKey === null) {
    if (isProduction) {
      throw new Error(
        "ENV_ENCRYPTION_KEY must be explicitly configured with at least 32 characters in production."
      );
    }
    return null;
  }

  if (Buffer.isBuffer(options.envEncryptionKey)) {
    return options.envEncryptionKey;
  }

  const configured = options.envEncryptionKey ?? process.env.ENV_ENCRYPTION_KEY;
  if (isProduction) {
    if (!configured || typeof configured !== "string" || configured.trim().length < 32) {
      throw new Error(
        "ENV_ENCRYPTION_KEY must be explicitly configured with at least 32 characters in production."
      );
    }
    return deriveEncryptionKey(configured);
  }

  if (configured && configured.trim().length > 0) {
    return deriveEncryptionKey(configured);
  }

  // Local development convenience: persist a local keyfile outside git so restarts preserve secrets
  if (keyDir) {
    const keyFile = path.join(keyDir, ".wiremint-key");
    try {
      if (fs.existsSync(keyFile)) {
        const raw = fs.readFileSync(keyFile, "utf8").trim();
        if (raw.length >= 32) {
          return deriveEncryptionKey(raw);
        }
      }
      if (!fs.existsSync(keyDir)) {
        fs.mkdirSync(keyDir, { recursive: true });
      }
      const generated = crypto.randomBytes(32).toString("hex");
      fs.writeFileSync(keyFile, generated, { encoding: "utf8", mode: 0o600 });
      return deriveEncryptionKey(generated);
    } catch {
      // Fall back to ephemeral process key if filesystem is read-only
    }
  }

  return crypto.randomBytes(32);
}

  const isProduction = process.env.NODE_ENV === "production";
  const envTtlMs = process.env.SESSION_TTL_MS ? Number(process.env.SESSION_TTL_MS) : undefined;
  const envMaxSessions = process.env.MAX_SESSIONS ? Number(process.env.MAX_SESSIONS) : undefined;
  const requireSession = options.requireSession ?? process.env.REQUIRE_SESSION === "true";
  const sessionSecret = resolveServerSessionSecret(options, isProduction);
  const keyDir =
    options.environmentsStoragePath !== undefined
      ? options.environmentsStoragePath
        ? path.dirname(options.environmentsStoragePath)
        : null
      : dataDir;
  const envEncryptionKey = resolveServerEncryptionKey(options, keyDir, isProduction);
  const trustProxy = options.trustProxy ?? process.env.TRUST_PROXY === "true";

  const parseLimitNum = (val: string | undefined, fallback: number): number => {
    const n = val ? Number(val) : NaN;
    return Number.isFinite(n) && n > 0 ? Math.floor(n) : fallback;
  };

  const sessionRateLimiter = new RateLimiter(
    options.sessionCreateRateLimit?.maxRequests ??
      parseLimitNum(process.env.SESSION_CREATE_RATE_LIMIT_MAX, 20),
    options.sessionCreateRateLimit?.windowMs ??
      parseLimitNum(process.env.SESSION_CREATE_RATE_LIMIT_WINDOW_MS, 60_000)
  );
  const apiRateLimiter = new RateLimiter(
    options.apiRateLimit?.maxRequests ??
      parseLimitNum(process.env.API_RATE_LIMIT_MAX, 180),
    options.apiRateLimit?.windowMs ??
      parseLimitNum(process.env.API_RATE_LIMIT_WINDOW_MS, 60_000)
  );
  const mockApiRateLimiter = new RateLimiter(
    options.mockApiRateLimit?.maxRequests ??
      parseLimitNum(process.env.MOCK_API_RATE_LIMIT_MAX, 300),
    options.mockApiRateLimit?.windowMs ??
      parseLimitNum(process.env.MOCK_API_RATE_LIMIT_WINDOW_MS, 60_000)
  );
  const ipApiRateLimiter = new RateLimiter(
    options.ipApiRateLimit?.maxRequests ??
      parseLimitNum(process.env.IP_API_RATE_LIMIT_MAX, 600),
    options.ipApiRateLimit?.windowMs ??
      parseLimitNum(process.env.IP_API_RATE_LIMIT_WINDOW_MS, 60_000)
  );
  const ipMockApiRateLimiter = new RateLimiter(
    options.ipMockApiRateLimit?.maxRequests ??
      parseLimitNum(process.env.IP_MOCK_API_RATE_LIMIT_MAX, 1000),
    options.ipMockApiRateLimit?.windowMs ??
      parseLimitNum(process.env.IP_MOCK_API_RATE_LIMIT_WINDOW_MS, 60_000)
  );

  const checkRateLimitWithLimiter = (
    limiter: RateLimiter,
    rateKey: string,
    res: ServerResponse
  ): boolean => {
    const check = limiter.check(rateKey);
    if (!check.allowed) {
      res.setHeader("Retry-After", String(check.retryAfterSeconds));
      res.writeHead(429, { "Content-Type": "application/json" });
      res.end(
        JSON.stringify({
          error: "TooManyRequests",
          message: "Rate limit exceeded. Please retry later.",
        })
      );
      return false;
    }
    return true;
  };

  const checkIpCeilingRateLimit = (
    pathname: string,
    clientIp: string,
    res: ServerResponse
  ): boolean => {
    if (pathname === "/health" || pathname === "/_server/health" || pathname === "/server/health") {
      return true;
    }
    if (pathname.startsWith("/_server/") || pathname.startsWith("/server/")) {
      return checkRateLimitWithLimiter(ipApiRateLimiter, `ip:${clientIp}`, res);
    }
    if (pathname.startsWith("/api")) {
      return checkRateLimitWithLimiter(ipMockApiRateLimiter, `ip:${clientIp}`, res);
    }
    return true;
  };

  const checkEndpointRateLimit = (
    pathname: string,
    rateKey: string,
    res: ServerResponse
  ): boolean => {
    // Health endpoints are exempt from rate limiting
    if (pathname === "/health" || pathname === "/_server/health" || pathname === "/server/health") {
      return true;
    }

    let limiter: RateLimiter | null = null;
    if (pathname.startsWith("/_server/") || pathname.startsWith("/server/")) {
      limiter = apiRateLimiter;
    } else if (pathname.startsWith("/api")) {
      limiter = mockApiRateLimiter;
    }

    if (!limiter) return true;

    return checkRateLimitWithLimiter(limiter, rateKey, res);
  };

  const sessions = new SessionRegistry({
    sessionsStorageDir: resolvedSessionsDir,
    localRoutesPath: routesPath || undefined,
    localCollectionsPath: collectionsPath || undefined,
    localEnvironmentsPath: envsPath || undefined,
    allowedOrigins,
    sessionTtlMs: options.sessionTtlMs ?? (envTtlMs && envTtlMs > 0 ? envTtlMs : undefined),
    cleanupIntervalMs: options.cleanupIntervalMs,
    maxSessions: options.maxSessions ?? (envMaxSessions && envMaxSessions > 0 ? envMaxSessions : undefined),
    envEncryptionKey,
  });

  const server = createServer(async (req: IncomingMessage, res: ServerResponse) => {
    // Host header validation (DNS rebinding / Host header injection protection)
    const hostHeader = req.headers.host;
    if (!isHostAllowed(hostHeader, allowedHosts)) {
      res.writeHead(400, { "Content-Type": "application/json" });
      res.end(
        JSON.stringify({
          error: "InvalidHost",
          message: "Host header is invalid or untrusted",
        })
      );
      return;
    }

    // Origin header allowlist check
    const rawOrigin = req.headers.origin;
    const origin = typeof rawOrigin === "string" ? rawOrigin : undefined;

    if (origin) {
      if (!isOriginAllowed(origin, allowedOrigins)) {
        res.writeHead(403, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: "Forbidden", message: "Origin not allowed" }));
        return;
      }
      // Explicit allowed origin reflection with credentials support (never wildcard *)
      res.setHeader("Access-Control-Allow-Origin", origin);
      res.setHeader("Access-Control-Allow-Credentials", "true");
      res.setHeader("Vary", "Origin");
      res.setHeader("Access-Control-Allow-Methods", "GET,POST,PUT,PATCH,DELETE,OPTIONS");
      res.setHeader(
        "Access-Control-Allow-Headers",
        "Content-Type,Authorization,x-wiremint-scenario,x-api-key,x-wiremint-session"
      );
      res.setHeader("Access-Control-Expose-Headers", "x-wiremint-session");
      res.setHeader("Access-Control-Max-Age", "86400");
    }

    // Handle preflight OPTIONS
    if (req.method === "OPTIONS") {
      res.writeHead(204);
      res.end();
      return;
    }

    const url = new URL(req.url ?? "/", `http://${req.headers.host ?? "localhost"}`);
    const isSecureCookie =
      options.cookieSecure ??
      (process.env.NODE_ENV === "production" || req.headers["x-forwarded-proto"] === "https");

    // Sec-Fetch-Site check: reject cross-site requests on control plane / mutation endpoints
    const secFetchSite = req.headers["sec-fetch-site"];
    const secFetchMode = req.headers["sec-fetch-mode"];
    if (secFetchSite === "cross-site") {
      const isTopLevelNavigation =
        secFetchMode === "navigate" && (req.method === "GET" || req.method === "HEAD");
      if (!isTopLevelNavigation) {
        res.writeHead(403, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: "Forbidden", message: "Cross-site requests are rejected" }));
        return;
      }
    }

    // Static asset & SPA serving for frontend routes
    if (!isBackendRoute(url.pathname)) {
      await serveStaticOrSpa(req, res, url, webDistDir);
      return;
    }

    // ---------------------------------------------------------
    // Session Lifecycle Endpoints (M07.2 / M07.3)
    // ---------------------------------------------------------

    // Create a new isolated session: POST /_server/sessions
    if (
      req.method === "POST" &&
      (url.pathname === "/_server/sessions" || url.pathname === "/server/sessions")
    ) {
      const clientIp = getClientIp(req, trustProxy);
      const rateCheck = sessionRateLimiter.check(clientIp);
      if (!rateCheck.allowed) {
        res.setHeader("Retry-After", String(rateCheck.retryAfterSeconds));
        res.writeHead(429, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            error: "TooManyRequests",
            message: "Session creation rate limit exceeded. Please try again later.",
          })
        );
        return;
      }

      let created: PlaygroundSession;
      try {
        created = sessions.createSession();
      } catch (err) {
        if (err instanceof SessionLimitReachedError) {
          res.setHeader("Retry-After", "60");
          res.writeHead(429, { "Content-Type": "application/json" });
          res.end(
            JSON.stringify({
              error: "MaxSessionsReached",
              message: err.message,
            })
          );
          return;
        }
        throw err;
      }
      const signedToken = signSessionToken(created.id, sessionSecret);
      res.setHeader("X-Wiremint-Session", created.id);
      res.setHeader("Set-Cookie", buildSessionCookie(signedToken, { secure: isSecureCookie }));
      res.writeHead(201, { "Content-Type": "application/json" });
      res.end(
        JSON.stringify(
          {
            status: "created",
            sessionId: created.id,
            expiresAt: new Date(created.expiresAt).toISOString(),
            ttlMs: sessions.sessionTtlMs,
          },
          null,
          2
        )
      );
      return;
    }

    // Health check without exposing sensitive session/environment data when unauthenticated in strict mode
    const isHealthPath =
      url.pathname === "/health" ||
      url.pathname === "/_server/health" ||
      url.pathname === "/server/health";

    // Resolve & authenticate session via signed HttpOnly cookie
    const cookieToken = extractCookieValue(req.headers.cookie, "wiremint_session");
    const rawHeaderSessionId = req.headers["x-wiremint-session"];
    const headerSessionId =
      typeof rawHeaderSessionId === "string" && rawHeaderSessionId.trim()
        ? rawHeaderSessionId.trim()
        : undefined;

    if (isHealthPath && requireSession && !cookieToken && !headerSessionId) {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(
        JSON.stringify(
          {
            status: "healthy",
            service: "wiremint-playground-backend",
            timestamp: new Date().toISOString(),
            uptimeSeconds: Math.floor(process.uptime()),
            requireSession: true,
          },
          null,
          2
        )
      );
      return;
    }

    let session: PlaygroundSession;
    const requestClientIp = getClientIp(req, trustProxy);

    if (cookieToken !== undefined) {
      // Enforce IP-level ceiling before cookie validation so forged/invalid/expired cookies cannot bypass rate limiting
      if (!checkIpCeilingRateLimit(url.pathname, requestClientIp, res)) {
        return;
      }
      const verifiedSessionId = verifySessionToken(cookieToken, sessionSecret);
      if (!verifiedSessionId) {
        res.setHeader(
          "Set-Cookie",
          buildSessionCookie("", { secure: isSecureCookie, maxAgeZero: true })
        );
        res.writeHead(401, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            error: "InvalidSessionToken",
            message: "Session token is invalid or tampered.",
          })
        );
        return;
      }

      if (headerSessionId && headerSessionId !== verifiedSessionId) {
        res.writeHead(403, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            error: "SessionMismatch",
            message: "Session header does not match authenticated session cookie.",
          })
        );
        return;
      }

      const lookup = sessions.getSession(verifiedSessionId);
      if (lookup.status === "invalid") {
        res.writeHead(400, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            error: "InvalidSessionId",
            message: "Malformed session identifier",
          })
        );
        return;
      }
      if (lookup.status === "expired") {
        res.setHeader(
          "Set-Cookie",
          buildSessionCookie("", { secure: isSecureCookie, maxAgeZero: true })
        );
        res.writeHead(401, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            error: "SessionExpired",
            message: "Session has expired. Create a new session via POST /_server/sessions.",
          })
        );
        return;
      }
      if (lookup.status === "not_found") {
        res.setHeader(
          "Set-Cookie",
          buildSessionCookie("", { secure: isSecureCookie, maxAgeZero: true })
        );
        res.writeHead(401, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            error: "UnknownSession",
            message: "Unknown or invalid session identifier.",
          })
        );
        return;
      }
      session = lookup.session;
    } else if (headerSessionId !== undefined) {
      if (!checkIpCeilingRateLimit(url.pathname, requestClientIp, res)) {
        return;
      }
      if (!checkEndpointRateLimit(url.pathname, `ip:${requestClientIp}`, res)) {
        return;
      }
      // Do not trust a bare client-provided session ID header without a signed session cookie
      if (!isValidSessionId(headerSessionId)) {
        res.writeHead(400, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            error: "InvalidSessionId",
            message: "Malformed session identifier",
          })
        );
        return;
      }
      res.writeHead(401, { "Content-Type": "application/json" });
      res.end(
        JSON.stringify({
          error: "SessionAuthRequired",
          message: "Signed session cookie is required; X-Wiremint-Session header alone is not accepted.",
        })
      );
      return;
    } else if (requireSession) {
      if (!checkIpCeilingRateLimit(url.pathname, requestClientIp, res)) {
        return;
      }
      if (!checkEndpointRateLimit(url.pathname, `ip:${requestClientIp}`, res)) {
        return;
      }
      res.writeHead(401, { "Content-Type": "application/json" });
      res.end(
        JSON.stringify({
          error: "SessionRequired",
          message: "Authenticated session cookie required. Create one via POST /_server/sessions.",
        })
      );
      return;
    } else {
      if (!checkIpCeilingRateLimit(url.pathname, requestClientIp, res)) {
        return;
      }
      session = sessions.getOrCreateLocalSession();
    }

    // Apply per-session rate limiting for authenticated sessions, or IP-based fallback for local/unauthenticated
    const rateKey = !session.isLocalDefault
      ? `session:${session.id}`
      : `ip:${requestClientIp}`;
    if (!checkEndpointRateLimit(url.pathname, rateKey, res)) {
      return;
    }

    // Get current session info: GET /_server/sessions/current
    if (
      req.method === "GET" &&
      (url.pathname === "/_server/sessions/current" || url.pathname === "/server/sessions/current")
    ) {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(
        JSON.stringify(
          {
            status: "ok",
            sessionId: session.id,
            isLocalDefault: session.isLocalDefault,
            expiresAt: Number.isFinite(session.expiresAt)
              ? new Date(session.expiresAt).toISOString()
              : null,
          },
          null,
          2
        )
      );
      return;
    }

    // Destroy current explicit session: DELETE /_server/sessions/current
    if (
      req.method === "DELETE" &&
      (url.pathname === "/_server/sessions/current" || url.pathname === "/server/sessions/current")
    ) {
      if (session.isLocalDefault) {
        res.writeHead(400, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            error: "CannotDestroyLocalSession",
            message: "Cannot delete the local default session.",
          })
        );
        return;
      }
      await sessions.destroySessionAsync(session.id);
      res.setHeader(
        "Set-Cookie",
        buildSessionCookie("", { secure: isSecureCookie, maxAgeZero: true })
      );
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ status: "deleted", sessionId: session.id }));
      return;
    }

    const { wiremint, customRoutes, collections, environments } = session;
    sessions.enterRequest(session);
    try {

    // Backend Control / System Health Endpoint
    if (url.pathname === "/health" || url.pathname === "/_server/health" || url.pathname === "/server/health") {
      const payload = {
        status: "healthy",
        service: "wiremint-playground-backend",
        timestamp: new Date().toISOString(),
        uptimeSeconds: Math.floor(process.uptime()),
        wiremint: {
          status: "ready",
          basePath: "/api",
          routes: wiremint.routes(),
          simulation: wiremint.getSimulation() ?? null,
          activeScenario: wiremint.getScenario(),
          scenarios: wiremint.listScenarios().map((s) => s.id),
          inspector: {
            enabled: wiremint.inspect().isEnabled,
            retainedRequests: wiremint.inspect().size,
          },
          customRoutesCount: customRoutes.list().length,
        },
        collectionsCount: collections.list().length,
        environmentsCount: environments.list().length,
        activeEnvironment: environments.getActive().name,
      };

      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify(payload, null, 2));
      return;
    }

    // ---------------------------------------------------------
    // Collections Endpoints (M06)
    // ---------------------------------------------------------

    // List collections: GET /_server/collections
    if (
      req.method === "GET" &&
      (url.pathname === "/_server/collections" || url.pathname === "/server/collections")
    ) {
      const list = collections.list();
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ status: "ok", count: list.length, collections: list }, null, 2));
      return;
    }

    // Create collection: POST /_server/collections
    if (
      req.method === "POST" &&
      (url.pathname === "/_server/collections" || url.pathname === "/server/collections")
    ) {
      try {
        const body = (await readJsonBody(req)) as CreateCollectionInput;
        const created = collections.create(body);
        res.writeHead(201, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify(
            {
              status: "created",
              message: "Collection created successfully",
              collection: created,
            },
            null,
            2
          )
        );
      } catch (err) {
        sendErrorResponse(res, err, 400, "InvalidCollection");
      }
      return;
    }

    // Collection sub-resource: requests in collection
    // Pattern 1: /_server/collections/:id/requests
    const colRequestsMatch = url.pathname.match(
      /^\/(?:_server|server)\/collections\/([^/?#]+)\/requests(?:\/([^/?#]+))?(?:\/([^/?#]+))?$/
    );
    if (colRequestsMatch) {
      const colId = decodeURIComponent(colRequestsMatch[1]);
      const reqId = colRequestsMatch[2] ? decodeURIComponent(colRequestsMatch[2]) : undefined;
      const action = colRequestsMatch[3] ? decodeURIComponent(colRequestsMatch[3]) : undefined;

      // POST /_server/collections/:id/requests -> Add request
      if (req.method === "POST" && !reqId) {
        try {
          const body = (await readJsonBody(req)) as SaveRequestInput;
          const saved = collections.addRequest(colId, body);
          res.writeHead(201, { "Content-Type": "application/json" });
          res.end(
            JSON.stringify(
              {
                status: "created",
                message: "Request saved to collection",
                request: saved,
              },
              null,
              2
            )
          );
        } catch (err) {
          sendErrorResponse(res, err, 400, "InvalidRequest");
        }
        return;
      }

      // POST /_server/collections/:id/requests/:reqId/duplicate -> Duplicate request
      if (req.method === "POST" && reqId && action === "duplicate") {
        try {
          const duplicated = collections.duplicateRequest(colId, reqId);
          res.writeHead(201, { "Content-Type": "application/json" });
          res.end(
            JSON.stringify(
              {
                status: "created",
                message: "Request duplicated successfully",
                request: duplicated,
              },
              null,
              2
            )
          );
        } catch (err) {
          sendErrorResponse(res, err, 404, "NotFound");
        }
        return;
      }

      // PUT /_server/collections/:id/requests/:reqId -> Update request
      if (req.method === "PUT" && reqId && !action) {
        try {
          const body = (await readJsonBody(req)) as Partial<SaveRequestInput>;
          const updated = collections.updateRequest(colId, reqId, body);
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(
            JSON.stringify(
              {
                status: "updated",
                message: "Saved request updated successfully",
                request: updated,
              },
              null,
              2
            )
          );
        } catch (err) {
          sendErrorResponse(res, err, 400, "InvalidRequest");
        }
        return;
      }

      // DELETE /_server/collections/:id/requests/:reqId -> Delete request
      if (req.method === "DELETE" && reqId && !action) {
        const deleted = collections.deleteRequest(colId, reqId);
        if (!deleted) {
          res.writeHead(404, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ error: "NotFound", message: "Request not found in collection" }));
          return;
        }
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ status: "deleted", message: "Saved request deleted successfully" }, null, 2));
        return;
      }
    }

    // Single collection operations: /_server/collections/:id
    const singleColMatch = url.pathname.match(/^\/(?:_server|server)\/collections\/([^/?#]+)$/);
    if (singleColMatch) {
      const colId = decodeURIComponent(singleColMatch[1]);

      // GET /_server/collections/:id
      if (req.method === "GET") {
        const col = collections.get(colId);
        if (!col) {
          res.writeHead(404, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ error: "NotFound", message: `Collection '${colId}' not found` }));
          return;
        }
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ status: "ok", collection: col }, null, 2));
        return;
      }

      // PUT /_server/collections/:id
      if (req.method === "PUT") {
        try {
          const body = (await readJsonBody(req)) as UpdateCollectionInput;
          const updated = collections.update(colId, body);
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(
            JSON.stringify(
              {
                status: "updated",
                message: "Collection updated successfully",
                collection: updated,
              },
              null,
              2
            )
          );
        } catch (err) {
          sendErrorResponse(res, err, 400, "InvalidCollection");
        }
        return;
      }

      // DELETE /_server/collections/:id
      if (req.method === "DELETE") {
        const deleted = collections.delete(colId);
        if (!deleted) {
          res.writeHead(404, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ error: "NotFound", message: `Collection '${colId}' not found` }));
          return;
        }
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ status: "deleted", message: "Collection deleted successfully" }, null, 2));
        return;
      }
    }

    // ---------------------------------------------------------
    // Environments Endpoints (M06)
    // ---------------------------------------------------------

    // List environments: GET /_server/environments
    if (
      req.method === "GET" &&
      (url.pathname === "/_server/environments" || url.pathname === "/server/environments")
    ) {
      const list = environments.listMasked();
      const active = environments.getActiveMasked();
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(
        JSON.stringify(
          {
            status: "ok",
            activeId: environments.getActiveId(),
            activeEnvironmentId: environments.getActiveId(),
            activeEnvironment: active,
            environments: list,
          },
          null,
          2
        )
      );
      return;
    }

    // Create environment: POST /_server/environments
    if (
      req.method === "POST" &&
      (url.pathname === "/_server/environments" || url.pathname === "/server/environments")
    ) {
      try {
        const body = (await readJsonBody(req)) as CreateEnvironmentInput;
        const created = environments.maskEnvironment(environments.create(body));
        res.writeHead(201, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify(
            {
              status: "created",
              message: "Environment created successfully",
              environment: created,
            },
            null,
            2
          )
        );
      } catch (err) {
        sendErrorResponse(res, err, 400, "InvalidEnvironment");
      }
      return;
    }

    // Get active environment: GET /_server/environments/active
    if (
      req.method === "GET" &&
      (url.pathname === "/_server/environments/active" || url.pathname === "/server/environments/active")
    ) {
      const active = environments.getActiveMasked();
      const activeId = environments.getActiveId();
      const vars = environments.getVariablesMapMasked(activeId);
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(
        JSON.stringify(
          {
            status: "ok",
            activeId,
            activeEnvironmentId: activeId,
            environment: active,
            activeEnvironment: active,
            variablesMap: vars,
          },
          null,
          2
        )
      );
      return;
    }

    // Set active environment: POST /_server/environments/active
    if (
      req.method === "POST" &&
      (url.pathname === "/_server/environments/active" || url.pathname === "/server/environments/active")
    ) {
      try {
        const body = (await readJsonBody(req)) as { id?: unknown; environmentId?: unknown };
        const rawId = typeof body?.id === "string" ? body.id : typeof body?.environmentId === "string" ? body.environmentId : "";
        if (!rawId || !rawId.trim()) {
          res.writeHead(400, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ error: "InvalidRequest", message: "Environment ID is required" }));
          return;
        }
        const active = environments.maskEnvironment(environments.setActiveId(rawId.trim()));
        const vars = environments.getVariablesMapMasked(active.id);
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify(
            {
              status: "ok",
              message: `Active environment switched to '${active.name}'`,
              activeId: active.id,
              activeEnvironmentId: active.id,
              environment: active,
              variablesMap: vars,
            },
            null,
            2
          )
        );
      } catch (err) {
        sendErrorResponse(res, err, 404, "NotFound");
      }
      return;
    }

    // Extract response value into variable: POST /_server/environments/extract-variable
    if (
      req.method === "POST" &&
      (url.pathname === "/_server/environments/extract-variable" ||
        url.pathname === "/server/environments/extract-variable")
    ) {
      try {
        const body = (await readJsonBody(req)) as ExtractVariableInput;
        const result = environments.extractVariable(body);
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify(
            {
              status: "ok",
              message: `Saved '${result.key}' = '${result.value}' to environment`,
              result,
              extractedValue: result.extractedValue,
              variable: result.variable,
            },
            null,
            2
          )
        );
      } catch (err) {
        sendErrorResponse(res, err, 400, "ExtractionFailed");
      }
      return;
    }

    // Interpolation test/preview: POST /_server/environments/interpolate
    if (
      req.method === "POST" &&
      (url.pathname === "/_server/environments/interpolate" ||
        url.pathname === "/server/environments/interpolate")
    ) {
      try {
        const body = (await readJsonBody(req)) as {
          text?: string;
          url?: string;
          params?: Array<{ key: string; value: string; enabled?: boolean }>;
          headers?: Array<{ key: string; value: string; enabled?: boolean }>;
          body?: string;
          environmentId?: string;
        };

        const vars = environments.getVariablesMap(body.environmentId);
        const allMissing = new Set<string>();
        const allApplied = new Set<string>();

        if (typeof body.text === "string") {
          const resText = interpolateEnvironmentVariables(body.text, vars);
          resText.missingVariables.forEach((v) => allMissing.add(v));
          resText.appliedVariables.forEach((v) => allApplied.add(v));
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(
            JSON.stringify(
              {
                status: "ok",
                resolved: resText.resolved,
                result: resText,
                missingVariables: Array.from(allMissing),
                appliedVariables: Array.from(allApplied),
              },
              null,
              2
            )
          );
          return;
        }

        // Multi-field interpolation (URL, params, headers, body)
        let resolvedUrl: string | undefined = undefined;
        if (typeof body.url === "string") {
          const uRes = interpolateEnvironmentVariables(body.url, vars);
          resolvedUrl = uRes.resolved;
          uRes.missingVariables.forEach((v) => allMissing.add(v));
          uRes.appliedVariables.forEach((v) => allApplied.add(v));
        }

        let resolvedHeaders: Array<{ key: string; value: string }> | undefined = undefined;
        if (Array.isArray(body.headers)) {
          resolvedHeaders = body.headers.map((h) => {
            const hRes = interpolateEnvironmentVariables(h.value || "", vars);
            hRes.missingVariables.forEach((v) => allMissing.add(v));
            hRes.appliedVariables.forEach((v) => allApplied.add(v));
            return { key: h.key, value: hRes.resolved };
          });
        }

        let resolvedParams: Array<{ key: string; value: string }> | undefined = undefined;
        if (Array.isArray(body.params)) {
          resolvedParams = body.params.map((p) => {
            const pRes = interpolateEnvironmentVariables(p.value || "", vars);
            pRes.missingVariables.forEach((v) => allMissing.add(v));
            pRes.appliedVariables.forEach((v) => allApplied.add(v));
            return { key: p.key, value: pRes.resolved };
          });
        }

        let resolvedBody: string | undefined = undefined;
        if (typeof body.body === "string") {
          const bRes = interpolateEnvironmentVariables(body.body, vars);
          resolvedBody = bRes.resolved;
          bRes.missingVariables.forEach((v) => allMissing.add(v));
          bRes.appliedVariables.forEach((v) => allApplied.add(v));
        }

        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify(
            {
              status: "ok",
              url: resolvedUrl,
              headers: resolvedHeaders,
              params: resolvedParams,
              body: resolvedBody,
              missingVariables: Array.from(allMissing),
              appliedVariables: Array.from(allApplied),
            },
            null,
            2
          )
        );
      } catch (err) {
        sendErrorResponse(res, err, 400, "InterpolationError");
      }
      return;
    }

    // Single environment operations: /_server/environments/:id
    const singleEnvMatch = url.pathname.match(
      /^\/(?:_server|server)\/environments\/([^/?#]+)(?:\/([^/?#]+))?$/
    );
    if (singleEnvMatch) {
      const envId = decodeURIComponent(singleEnvMatch[1]);
      const action = singleEnvMatch[2] ? decodeURIComponent(singleEnvMatch[2]) : undefined;

      // Duplicate environment: POST /_server/environments/:id/duplicate
      if (req.method === "POST" && action === "duplicate") {
        try {
          const duplicated = environments.maskEnvironment(environments.duplicate(envId));
          res.writeHead(201, { "Content-Type": "application/json" });
          res.end(
            JSON.stringify(
              {
                status: "created",
                message: "Environment duplicated successfully",
                environment: duplicated,
              },
              null,
              2
            )
          );
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          res.writeHead(404, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ error: "NotFound", message: msg }));
        }
        return;
      }

      // GET /_server/environments/:id
      if (req.method === "GET" && !action) {
        const env = environments.getMasked(envId);
        if (!env) {
          res.writeHead(404, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ error: "NotFound", message: `Environment '${envId}' not found` }));
          return;
        }
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ status: "ok", environment: env }, null, 2));
        return;
      }

      // PUT /_server/environments/:id
      if (req.method === "PUT" && !action) {
        try {
          const body = (await readJsonBody(req)) as UpdateEnvironmentInput;
          const updated = environments.maskEnvironment(environments.update(envId, body));
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(
            JSON.stringify(
              {
                status: "updated",
                message: "Environment updated successfully",
                environment: updated,
              },
              null,
              2
            )
          );
        } catch (err) {
          sendErrorResponse(res, err, 400, "InvalidEnvironment");
        }
        return;
      }

      // DELETE /_server/environments/:id
      if (req.method === "DELETE" && !action) {
        try {
          const deleted = environments.delete(envId);
          if (!deleted) {
            res.writeHead(404, { "Content-Type": "application/json" });
            res.end(JSON.stringify({ error: "NotFound", message: `Environment '${envId}' not found` }));
            return;
          }
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ status: "deleted", message: "Environment deleted successfully" }, null, 2));
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          res.writeHead(400, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ error: "DeleteFailed", message: msg }));
        }
        return;
      }
    }

    // ---------------------------------------------------------
    // Custom Dynamic Routes Management Endpoints (M05)
    // ---------------------------------------------------------

    // List all custom routes: GET /_server/routes
    if (
      req.method === "GET" &&
      (url.pathname === "/_server/routes" || url.pathname === "/server/routes")
    ) {
      const routes = customRoutes.list();
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(
        JSON.stringify(
          {
            status: "ok",
            count: routes.length,
            routes,
          },
          null,
          2
        )
      );
      return;
    }

    // Create a new custom route: POST /_server/routes
    if (
      req.method === "POST" &&
      (url.pathname === "/_server/routes" || url.pathname === "/server/routes")
    ) {
      try {
        const body = (await readJsonBody(req)) as CreateCustomRouteInput;
        const newRoute = customRoutes.create(body);
        res.writeHead(201, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify(
            {
              status: "created",
              message: "Custom route created successfully",
              route: newRoute,
            },
            null,
            2
          )
        );
      } catch (err) {
        sendErrorResponse(res, err, 400, "InvalidRoute");
      }
      return;
    }

    // Single custom route operations: /_server/routes/:id
    const singleRouteMatch = url.pathname.match(/^\/(?:_server|server)\/routes\/([^/?#]+)$/);
    if (singleRouteMatch) {
      const routeId = decodeURIComponent(singleRouteMatch[1]);

      // GET /_server/routes/:id
      if (req.method === "GET") {
        const route = customRoutes.get(routeId);
        if (!route) {
          res.writeHead(404, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ error: "NotFound", message: `Custom route '${routeId}' not found.` }));
          return;
        }

        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ status: "ok", route }, null, 2));
        return;
      }

      // PUT or PATCH /_server/routes/:id
      if (req.method === "PUT" || req.method === "PATCH") {
        try {
          const body = (await readJsonBody(req)) as UpdateCustomRouteInput;
          const updated = customRoutes.update(routeId, body);
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(
            JSON.stringify(
              {
                status: "updated",
                message: "Custom route updated successfully",
                route: updated,
              },
              null,
              2
            )
          );
        } catch (err) {
          sendErrorResponse(res, err, 400, "InvalidRoute");
        }
        return;
      }

      // DELETE /_server/routes/:id
      if (req.method === "DELETE") {
        const deleted = customRoutes.delete(routeId);
        if (!deleted) {
          res.writeHead(404, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ error: "NotFound", message: `Custom route '${routeId}' not found.` }));
          return;
        }

        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify(
            {
              status: "deleted",
              message: "Custom route deleted successfully",
            },
            null,
            2
          )
        );
        return;
      }
    }

    // ---------------------------------------------------------
    // Scenario Management Endpoints (M04)
    // ---------------------------------------------------------

    // Read Scenarios: GET /_server/scenarios
    if (
      req.method === "GET" &&
      (url.pathname === "/_server/scenarios" || url.pathname === "/server/scenarios")
    ) {
      const activeScenario = wiremint.getScenario();
      const allScenarios = wiremint.listScenarios();

      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(
        JSON.stringify(
          {
            status: "ok",
            activeScenario,
            scenarios: allScenarios,
          },
          null,
          2
        )
      );
      return;
    }

    // Set Active Scenario: POST /_server/scenarios/active
    if (
      req.method === "POST" &&
      (url.pathname === "/_server/scenarios/active" || url.pathname === "/server/scenarios/active")
    ) {
      try {
        const body = (await readJsonBody(req)) as { scenarioId?: unknown };
        if (!body || typeof body.scenarioId !== "string" || !body.scenarioId.trim()) {
          res.writeHead(400, { "Content-Type": "application/json" });
          res.end(
            JSON.stringify({
              error: "InvalidScenarioId",
              message: "Missing or invalid 'scenarioId' property. Expected non-empty string.",
            })
          );
          return;
        }

        const scenarioId = body.scenarioId.trim();
        const availableScenarios = wiremint.listScenarios();
        const exists = availableScenarios.some((s) => s.id === scenarioId);

        if (!exists) {
          res.writeHead(400, { "Content-Type": "application/json" });
          res.end(
            JSON.stringify({
              error: "UnknownScenarioId",
              message: `Scenario '${scenarioId}' is not registered. Registered scenarios: ${availableScenarios.map((s) => s.id).join(", ")}.`,
            })
          );
          return;
        }

        wiremint.setScenario(scenarioId);
        const updated = wiremint.getScenario();

        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify(
            {
              status: "ok",
              message: `Active scenario updated to '${scenarioId}'`,
              activeScenario: updated,
            },
            null,
            2
          )
        );
      } catch (err) {
        sendErrorResponse(res, err, 400, "InvalidRequest");
      }
      return;
    }

    // Reset Scenario: POST /_server/scenarios/reset
    if (
      req.method === "POST" &&
      (url.pathname === "/_server/scenarios/reset" || url.pathname === "/server/scenarios/reset")
    ) {
      wiremint.clearScenario();
      wiremint.resetAllScenarios();
      const updated = wiremint.getScenario();

      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(
        JSON.stringify(
          {
            status: "reset",
            message: "Scenarios reset to default baseline state",
            activeScenario: updated,
          },
          null,
          2
        )
      );
      return;
    }

    // ---------------------------------------------------------
    // Request Inspector Endpoints (M04)
    // ---------------------------------------------------------

    // Inspector Stats: GET /_server/requests/stats
    if (
      req.method === "GET" &&
      (url.pathname === "/_server/requests/stats" || url.pathname === "/server/requests/stats")
    ) {
      const stats = wiremint.inspect().stats();
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ status: "ok", stats }, null, 2));
      return;
    }

    // Clear Inspector History: DELETE /_server/requests
    if (
      req.method === "DELETE" &&
      (url.pathname === "/_server/requests" || url.pathname === "/server/requests")
    ) {
      wiremint.inspect().clear();
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(
        JSON.stringify(
          {
            status: "cleared",
            message: "Request inspector history cleared successfully",
            totalRetained: 0,
          },
          null,
          2
        )
      );
      return;
    }

    // Specific Request Detail: GET /_server/requests/:id
    const requestDetailMatch = url.pathname.match(/^\/(?:_server|server)\/requests\/([^/?#]+)$/);
    if (req.method === "GET" && requestDetailMatch) {
      const reqId = decodeURIComponent(requestDetailMatch[1]);
      if (reqId !== "stats") {
        const record = wiremint.inspect().getRequest(reqId);
        if (!record) {
          res.writeHead(404, { "Content-Type": "application/json" });
          res.end(
            JSON.stringify({
              error: "NotFound",
              message: `Inspected request with ID '${reqId}' not found in inspector memory.`,
            })
          );
          return;
        }

        const scrubbedRecord = redactSecretValues(record, environments.getSecretValues());
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ status: "ok", request: scrubbedRecord }, null, 2));
        return;
      }
    }

    // Query Request History: GET /_server/requests
    if (
      req.method === "GET" &&
      (url.pathname === "/_server/requests" || url.pathname === "/server/requests")
    ) {
      const filter: RequestFilter = {
        order: (url.searchParams.get("order") as "newest-first" | "oldest-first") || "newest-first",
      };

      const limitParam = url.searchParams.get("limit");
      if (limitParam) {
        const parsedLimit = Number(limitParam);
        if (!Number.isNaN(parsedLimit) && parsedLimit > 0) {
          filter.limit = Math.min(200, parsedLimit);
        }
      } else {
        filter.limit = 50;
      }

      const methodParam = url.searchParams.get("method");
      if (methodParam && methodParam.trim()) {
        filter.method = methodParam.trim();
      }

      const scenarioIdParam = url.searchParams.get("scenarioId");
      if (scenarioIdParam && scenarioIdParam.trim()) {
        filter.scenarioId = scenarioIdParam.trim();
      }

      const outcomeParam = url.searchParams.get("outcome");
      if (outcomeParam && outcomeParam.trim()) {
        filter.outcome = outcomeParam.trim() as any;
      }

      const statusCodeParam = url.searchParams.get("statusCode");
      if (statusCodeParam && !Number.isNaN(Number(statusCodeParam))) {
        filter.statusCode = Number(statusCodeParam);
      }

      const searchParam = url.searchParams.get("search");
      if (searchParam && searchParam.trim()) {
        filter.search = searchParam.trim();
      }

      const rawRequests = wiremint.inspect().getRequests(filter);
      const requests = redactSecretValues(rawRequests, environments.getSecretValues());
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(
        JSON.stringify(
          {
            status: "ok",
            totalRetained: wiremint.inspect().size,
            count: requests.length,
            requests,
          },
          null,
          2
        )
      );
      return;
    }

    // ---------------------------------------------------------
    // Simulation Endpoints (M03)
    // ---------------------------------------------------------

    // Simulation Read Endpoint: GET /_server/simulation
    if (
      req.method === "GET" &&
      (url.pathname === "/_server/simulation" || url.pathname === "/server/simulation")
    ) {
      const activeSim = wiremint.getSimulation();
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(
        JSON.stringify(
          {
            status: "ok",
            simulation: activeSim ?? null,
            uiState: extractUiState(activeSim),
          },
          null,
          2
        )
      );
      return;
    }

    // Simulation Reset Endpoint: POST /_server/simulation/reset
    if (
      req.method === "POST" &&
      (url.pathname === "/_server/simulation/reset" || url.pathname === "/server/simulation/reset")
    ) {
      wiremint.setSimulation(null);
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(
        JSON.stringify(
          {
            status: "reset",
            message: "Simulation settings reset to baseline (disabled)",
            simulation: null,
            uiState: extractUiState(undefined),
          },
          null,
          2
        )
      );
      return;
    }

    // Simulation Update Endpoint: POST /_server/simulation
    if (
      req.method === "POST" &&
      (url.pathname === "/_server/simulation" || url.pathname === "/server/simulation")
    ) {
      try {
        const body = await readJsonBody(req);
        const parsedConfig = parseAndValidateSimulation(body);
        wiremint.setSimulation(parsedConfig);

        const updatedSim = wiremint.getSimulation();
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify(
            {
              status: "ok",
              message: parsedConfig === false ? "Simulation disabled" : "Simulation configuration updated",
              simulation: updatedSim ?? null,
              uiState: extractUiState(updatedSim),
            },
            null,
            2
          )
        );
      } catch (err) {
        sendErrorResponse(res, err, 400, "InvalidSimulationConfig");
      }
      return;
    }

    // ---------------------------------------------------------
    // Wiremint Mock API Forwarding
    // ---------------------------------------------------------
    if (url.pathname.startsWith("/api")) {
      try {
        await wiremint.handleRequest(req, res);
      } catch (err) {
        console.error("Wiremint handleRequest error:", err);
        if (!res.headersSent) {
          res.writeHead(500, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ error: "Internal Mock Server Error" }));
        }
      }
      return;
    }

    // Unmatched fallback
    res.writeHead(404, { "Content-Type": "application/json" });
    res.end(
      JSON.stringify({
        error: "Not Found",
        message: `Endpoint ${url.pathname} is not recognized. Try /health, /_server/collections, /_server/environments, or /api/health.`,
      })
    );
    } finally {
      sessions.exitRequest(session);
    }
  });

  server.requestTimeout = options.requestTimeoutMs ?? 60_000;
  server.headersTimeout = options.headersTimeoutMs ?? 65_000;
  server.keepAliveTimeout = options.keepAliveTimeoutMs ?? 5_000;

  return {
    server,
    sessions,
    get wiremint() {
      return sessions.getOrCreateLocalSession().wiremint;
    },
    get customRoutes() {
      return sessions.getOrCreateLocalSession().customRoutes;
    },
    get collections() {
      return sessions.getOrCreateLocalSession().collections;
    },
    get environments() {
      return sessions.getOrCreateLocalSession().environments;
    },
    start(port = 4000, host = "127.0.0.1") {
      return new Promise((resolve, reject) => {
        server.listen(port, host, () => {
          const address = server.address();
          if (address && typeof address === "object") {
            resolve({ port: address.port, host });
          } else {
            resolve({ port, host });
          }
        });
        server.once("error", reject);
      });
    },
    async stop() {
      sessions.dispose();
      await sessions.flushPendingCleanups();
      return new Promise<void>((resolve, reject) => {
        server.close((err) => {
          if (err) reject(err);
          else resolve();
        });
      });
    },
  };
}
