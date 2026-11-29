import { createWiremint, type WiremintInstance } from "@nareshbarua/wiremint";
import { interpolateValue } from "@nareshbarua/wiremint/config";
import type { CustomRouteRegistry } from "./customRoutes.js";
import { isOriginAllowed, DEFAULT_ALLOWED_ORIGINS } from "./security.js";

export interface PlaygroundWiremintOptions {
  allowedOrigins?: string[];
}

export function createPlaygroundWiremint(
  customRoutesRegistry?: CustomRouteRegistry,
  options?: PlaygroundWiremintOptions
): WiremintInstance {
  const wiremint = createWiremint({
    basePath: "/api",
    inspector: {
      enabled: true,
      maxEntries: 1000,
      captureRequestBody: true,
      captureResponseBody: true,
      sensitiveKeys: [
        "authorization",
        "cookie",
        "x-api-key",
        "api-key",
        "token",
        "secret",
        "password",
      ],
    },
  });

  // Register the 6 required application scenarios with descriptive metadata
  wiremint.scenario("normal", {
    name: "Normal",
    description: "Standard successful production responses",
  });

  wiremint.scenario("empty-state", {
    name: "Empty State",
    description: "Empty collections and zero-item responses",
  });

  wiremint.scenario("slow-network", {
    name: "Slow Network",
    description: "Simulated high-latency slow network responses",
  });

  wiremint.scenario("server-error", {
    name: "Server Error",
    description: "Simulated HTTP 500 server-side failures",
  });

  wiremint.scenario("offline", {
    name: "Offline",
    description: "Simulated connection drop or offline service outage",
  });

  wiremint.scenario("maintenance", {
    name: "Maintenance",
    description: "Simulated HTTP 503 scheduled maintenance mode",
  });

  const allowedOrigins = options?.allowedOrigins ?? DEFAULT_ALLOWED_ORIGINS;

  // Attach global middleware to ensure CORS headers on all Wiremint responses
  wiremint.use(async (ctx, next) => {
    const origin = ctx.headers["origin"] as string | undefined;
    if (origin && isOriginAllowed(origin, allowedOrigins)) {
      ctx.setHeader("Access-Control-Allow-Origin", origin);
      ctx.setHeader("Access-Control-Allow-Credentials", "true");
      ctx.setHeader("Vary", "Origin");
    }
    ctx.setHeader("Access-Control-Allow-Methods", "GET,POST,PUT,PATCH,DELETE,OPTIONS");
    ctx.setHeader(
      "Access-Control-Allow-Headers",
      "Content-Type,Authorization,x-wiremint-scenario,x-api-key,x-wiremint-session"
    );

    if (ctx.method === "OPTIONS") {
      ctx.statusCode = origin && isOriginAllowed(origin, allowedOrigins) ? 204 : 403;
      return;
    }

    await next();
  });

  // Dynamic Custom Route Dispatcher Middleware (M05)
  if (customRoutesRegistry) {
    wiremint.use(async (ctx, next) => {
      const match = customRoutesRegistry.match(ctx.method, ctx.path);
      if (match && match.route.enabled) {
        const route = match.route;

        // Apply route-specific response delay if configured
        if (route.delayMs > 0) {
          await new Promise((resolve) => setTimeout(resolve, route.delayMs));
        }

        ctx.statusCode = route.statusCode || 200;

        // Set response headers
        if (route.headers && typeof route.headers === "object") {
          for (const [k, v] of Object.entries(route.headers)) {
            ctx.setHeader(k, String(v));
          }
        }
        if (!ctx.responseHeaders["content-type"] && !ctx.responseHeaders["Content-Type"]) {
          ctx.setHeader("Content-Type", "application/json");
        }

        // Filter sensitive headers to prevent credential reflection in custom route templates
        const sanitizedHeaders: Record<string, string | string[] | undefined> = {};
        const SENSITIVE_HEADERS = new Set([
          "authorization",
          "cookie",
          "set-cookie",
          "x-api-key",
          "api-key",
          "token",
          "secret",
          "password",
          "proxy-authorization",
        ]);

        for (const [k, v] of Object.entries(ctx.headers)) {
          if (!SENSITIVE_HEADERS.has(k.toLowerCase())) {
            sanitizedHeaders[k] = v;
          }
        }

        // Prepare context for template interpolation (params, query, requestId, headers, body)
        const interpContext = {
          requestId: ctx.requestId,
          method: ctx.method as any,
          path: ctx.path,
          params: match.params,
          query: ctx.query,
          headers: sanitizedHeaders,
          body: ctx.body,
          signal: ctx.signal,
          scenario: ctx.scenario,
        };

        let responseBody = route.body;
        if (typeof responseBody === "string") {
          try {
            responseBody = JSON.parse(responseBody);
          } catch {}
        }

        const interpolated = interpolateValue(responseBody, interpContext);

        // Interpolate safe headers into template string tokens e.g. {{headers.x-custom}}
        // while strictly redacting sensitive headers e.g. {{headers.authorization}}, {{headers.cookie}}
        const replaceSafeHeaders = (val: unknown): unknown => {
          if (typeof val === "string") {
            return val.replace(/\{\{headers\.([a-zA-Z0-9_\-]+)\}\}/gi, (_match, headerKey) => {
              const lower = headerKey.toLowerCase();
              if (SENSITIVE_HEADERS.has(lower)) {
                return ""; // completely redact sensitive headers
              }
              const headerVal = sanitizedHeaders[lower] ?? sanitizedHeaders[headerKey];
              return headerVal !== undefined ? String(headerVal) : "";
            });
          }
          if (Array.isArray(val)) {
            return val.map(replaceSafeHeaders);
          }
          if (val !== null && typeof val === "object") {
            const out: Record<string, unknown> = {};
            for (const [k, v] of Object.entries(val)) {
              out[k] = replaceSafeHeaders(v);
            }
            return out;
          }
          return val;
        };

        ctx.responseBody = replaceSafeHeaders(interpolated);
        return; // Handled dynamically! Stop middleware execution.
      }

      await next();
    });
  }

  // Mock health endpoint: GET /api/health with scenario awareness
  wiremint.get<unknown>("/health", {
    default: () => ({
      status: 200,
      headers: { "Content-Type": "application/json" },
      body: {
        status: "ok",
        type: "wiremint-mock",
        endpoint: "/api/health",
        scenario: "default",
        timestamp: new Date().toISOString(),
      },
    }),
    scenarios: {
      normal: () => ({
        status: 200,
        headers: { "Content-Type": "application/json" },
        body: {
          status: "ok",
          type: "wiremint-mock",
          endpoint: "/api/health",
          scenario: "normal",
          timestamp: new Date().toISOString(),
        },
      }),
      "empty-state": () => ({
        status: 200,
        headers: { "Content-Type": "application/json" },
        body: {
          status: "ok",
          type: "wiremint-mock",
          endpoint: "/api/health",
          scenario: "empty-state",
          timestamp: new Date().toISOString(),
        },
      }),
      "slow-network": async () => {
        await new Promise((resolve) => setTimeout(resolve, 800));
        return {
          status: 200,
          headers: { "Content-Type": "application/json" },
          body: {
            status: "ok",
            type: "wiremint-mock",
            endpoint: "/api/health",
            scenario: "slow-network",
            delayed: true,
            delayMs: 800,
            timestamp: new Date().toISOString(),
          },
        };
      },
      "server-error": () => ({
        status: 500,
        headers: { "Content-Type": "application/json" },
        body: {
          error: "Internal Server Error",
          code: "ERR_HEALTH_CHECK_FAILED",
          scenario: "server-error",
          message: "Health check probe failed on dependency cluster",
        },
      }),
      offline: () => ({
        status: 503,
        headers: { "Content-Type": "application/json" },
        body: {
          error: "Service Unavailable",
          code: "NETWORK_OFFLINE",
          scenario: "offline",
          message: "Endpoint unreachable in simulated offline scenario",
        },
      }),
      maintenance: () => ({
        status: 503,
        headers: {
          "Content-Type": "application/json",
          "Retry-After": "120",
        },
        body: {
          error: "Service Unavailable",
          code: "SYSTEM_MAINTENANCE",
          scenario: "maintenance",
          message: "System is undergoing scheduled maintenance upgrade",
        },
      }),
    },
  });

  // Mock users collection: GET /api/users with scenario-specific responses
  wiremint.get<unknown>("/users", {
    default: () => ({
      status: 200,
      headers: { "Content-Type": "application/json" },
      body: {
        users: [
          { id: "usr_1", name: "Alice Developer", role: "developer" },
          { id: "usr_2", name: "Bob Tester", role: "qa" },
          { id: "usr_3", name: "Carol Architect", role: "architect" },
        ],
        total: 3,
        scenario: "default",
      },
    }),
    scenarios: {
      normal: () => ({
        status: 200,
        headers: { "Content-Type": "application/json" },
        body: {
          users: [
            { id: "usr_1", name: "Alice Developer", role: "developer" },
            { id: "usr_2", name: "Bob Tester", role: "qa" },
            { id: "usr_3", name: "Carol Architect", role: "architect" },
          ],
          total: 3,
          scenario: "normal",
        },
      }),
      "empty-state": () => ({
        status: 200,
        headers: { "Content-Type": "application/json" },
        body: {
          users: [],
          total: 0,
          message: "No users found in this scenario",
          scenario: "empty-state",
        },
      }),
      "slow-network": async () => {
        await new Promise((resolve) => setTimeout(resolve, 1200));
        return {
          status: 200,
          headers: { "Content-Type": "application/json" },
          body: {
            users: [
              { id: "usr_1", name: "Alice Developer", role: "developer" },
              { id: "usr_2", name: "Bob Tester", role: "qa" },
              { id: "usr_3", name: "Carol Architect", role: "architect" },
            ],
            total: 3,
            delayed: true,
            executedDelayMs: 1200,
            scenario: "slow-network",
          },
        };
      },
      "server-error": () => ({
        status: 500,
        headers: { "Content-Type": "application/json" },
        body: {
          error: "Internal Server Error",
          code: "ERR_DB_FAILURE",
          scenario: "server-error",
          message: "Failed to query users from primary database cluster",
        },
      }),
      offline: () => ({
        status: 503,
        headers: { "Content-Type": "application/json" },
        body: {
          error: "Offline Outage",
          code: "CONNECTION_FAILURE",
          scenario: "offline",
          message: "User directory service unreachable in offline scenario",
        },
      }),
      maintenance: () => ({
        status: 503,
        headers: {
          "Content-Type": "application/json",
          "Retry-After": "300",
        },
        body: {
          error: "Service Unavailable",
          code: "SYSTEM_MAINTENANCE",
          scenario: "maintenance",
          message: "User service is down for scheduled database migration",
        },
      }),
    },
  });

  // Mock users creation: POST /api/users for testing request payload recording & inspection
  wiremint.post<unknown>("/users", {
    default: ({ body }) => ({
      status: 201,
      headers: { "Content-Type": "application/json" },
      body: {
        success: true,
        user: {
          id: `usr_${Date.now().toString(36)}`,
          name: typeof body === "object" && body && "name" in body ? (body as { name: string }).name : "New Developer",
          role: typeof body === "object" && body && "role" in body ? (body as { role: string }).role : "contributor",
        },
        scenario: "default",
      },
    }),
    scenarios: {
      normal: ({ body }) => ({
        status: 201,
        headers: { "Content-Type": "application/json" },
        body: {
          success: true,
          user: {
            id: `usr_${Date.now().toString(36)}`,
            name: typeof body === "object" && body && "name" in body ? (body as { name: string }).name : "New Developer",
            role: typeof body === "object" && body && "role" in body ? (body as { role: string }).role : "contributor",
          },
          scenario: "normal",
        },
      }),
      "empty-state": () => ({
        status: 400,
        headers: { "Content-Type": "application/json" },
        body: {
          error: "User creation disabled in empty-state scenario",
          scenario: "empty-state",
        },
      }),
      "slow-network": async ({ body }) => {
        await new Promise((resolve) => setTimeout(resolve, 1000));
        return {
          status: 201,
          headers: { "Content-Type": "application/json" },
          body: {
            success: true,
            delayed: true,
            user: {
              id: `usr_${Date.now().toString(36)}`,
              name: typeof body === "object" && body && "name" in body ? (body as { name: string }).name : "New Developer",
              role: typeof body === "object" && body && "role" in body ? (body as { role: string }).role : "contributor",
            },
            scenario: "slow-network",
          },
        };
      },
      "server-error": () => ({
        status: 500,
        headers: { "Content-Type": "application/json" },
        body: {
          error: "Failed to persist user record",
          code: "ERR_STORAGE_WRITE",
          scenario: "server-error",
        },
      }),
      offline: () => ({
        status: 503,
        headers: { "Content-Type": "application/json" },
        body: {
          error: "Network unavailable",
          code: "CONNECTION_DROPPED",
          scenario: "offline",
        },
      }),
      maintenance: () => ({
        status: 503,
        headers: {
          "Content-Type": "application/json",
          "Retry-After": "300",
        },
        body: {
          error: "Read-only maintenance mode active",
          scenario: "maintenance",
        },
      }),
    },
  });

  // Async mock delayed endpoint: GET /api/delayed
  wiremint.get<unknown>("/delayed", {
    default: async ({ query }) => {
      const rawDelay = Array.isArray(query.delay) ? query.delay[0] : query.delay;
      const delay = Math.max(50, Math.min(10000, Number(rawDelay || 1200)));
      await new Promise((resolve) => setTimeout(resolve, delay));
      return {
        status: 200,
        headers: { "Content-Type": "application/json" },
        body: {
          status: "ok",
          message: `Response completed after ${delay}ms execution delay`,
          executedDelayMs: delay,
          endpoint: "/api/delayed",
          scenario: "default",
          timestamp: new Date().toISOString(),
        },
      };
    },
    scenarios: {
      "server-error": () => ({
        status: 500,
        headers: { "Content-Type": "application/json" },
        body: {
          error: "Delayed endpoint failure",
          code: "ERR_DELAYED_FAIL",
          scenario: "server-error",
        },
      }),
      offline: () => ({
        status: 503,
        headers: { "Content-Type": "application/json" },
        body: {
          error: "Network unavailable in offline scenario",
          scenario: "offline",
        },
      }),
      maintenance: () => ({
        status: 503,
        headers: { "Content-Type": "application/json", "Retry-After": "60" },
        body: {
          error: "Maintenance mode active",
          scenario: "maintenance",
        },
      }),
    },
  });

  return wiremint;
}
