import { createServer, type IncomingMessage, type ServerResponse, type Server } from "node:http";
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
} from "./security.js";

export * from "./security.js";

export interface ServerApp {
  server: Server;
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
  allowedOrigins?: string[];
  allowedHosts?: string[];
  requestTimeoutMs?: number;
  headersTimeoutMs?: number;
  keepAliveTimeoutMs?: number;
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

  const customRoutes = new CustomRouteRegistry(routesPath || undefined);
  const collections = new CollectionRegistry(collectionsPath || undefined);
  const environments = new EnvironmentRegistry(envsPath || undefined);
  const wiremint = createPlaygroundWiremint(customRoutes, { allowedOrigins });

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
      // Explicit allowed origin reflection (no wildcard *)
      res.setHeader("Access-Control-Allow-Origin", origin);
      res.setHeader("Vary", "Origin");
      res.setHeader("Access-Control-Allow-Methods", "GET,POST,PUT,PATCH,DELETE,OPTIONS");
      res.setHeader(
        "Access-Control-Allow-Headers",
        "Content-Type,Authorization,x-wiremint-scenario,x-api-key"
      );
      res.setHeader("Access-Control-Max-Age", "86400");
    }

    // Handle preflight OPTIONS
    if (req.method === "OPTIONS") {
      res.writeHead(204);
      res.end();
      return;
    }

    // Sec-Fetch-Site check: reject cross-site requests on control plane / mutation endpoints
    const secFetchSite = req.headers["sec-fetch-site"];
    if (secFetchSite === "cross-site") {
      res.writeHead(403, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "Forbidden", message: "Cross-site requests are rejected" }));
      return;
    }

    const url = new URL(req.url ?? "/", `http://${req.headers.host ?? "localhost"}`);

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
      const list = environments.list();
      const active = environments.getActive();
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
        const created = environments.create(body);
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
      const active = environments.getActive();
      const activeId = environments.getActiveId();
      const vars = environments.getVariablesMap(activeId);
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
        const active = environments.setActiveId(rawId.trim());
        const vars = environments.getVariablesMap(active.id);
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
          const duplicated = environments.duplicate(envId);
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
        const env = environments.get(envId);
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
          const updated = environments.update(envId, body);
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

        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ status: "ok", request: record }, null, 2));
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

      const requests = wiremint.inspect().getRequests(filter);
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
  });

  server.requestTimeout = options.requestTimeoutMs ?? 60_000;
  server.headersTimeout = options.headersTimeoutMs ?? 65_000;
  server.keepAliveTimeout = options.keepAliveTimeoutMs ?? 5_000;

  return {
    server,
    wiremint,
    customRoutes,
    collections,
    environments,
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
    stop() {
      return new Promise<void>((resolve, reject) => {
        server.close((err) => {
          if (err) reject(err);
          else resolve();
        });
      });
    },
  };
}
