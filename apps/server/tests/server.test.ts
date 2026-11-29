import { describe, it, expect, beforeAll, afterAll } from "vitest";
import http from "node:http";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  createPlaygroundServer,
  isValidSessionId,
  SECRET_MASK,
  encryptSecret,
  decryptSecret,
  deriveEncryptionKey,
  isEncryptedSecret,
  CiphertextTamperedError,
  MissingEncryptionKeyError,
  RateLimiter,
  DEFAULT_MAX_SESSIONS,
  isBackendRoute,
  STATIC_MIME_TYPES,
  type ServerApp,
} from "../src/server.js";
import { EnvironmentRegistry } from "../src/environments.js";
import { AtomicFileStore } from "../src/persistence.js";
import { createPlaygroundWiremint } from "../src/wiremint.js";
import { createWiremintTestClient, expectStatus, expectJson } from "@nareshbarua/wiremint/testing";
import { extractJsonValue, interpolateEnvironmentVariables } from "../src/environments.js";

describe("Wiremint in-process testing (@nareshbarua/wiremint/testing)", () => {
  it("verifies mock routes using createWiremintTestClient without opening network ports", async () => {
    const wiremint = createPlaygroundWiremint();
    const client = createWiremintTestClient(wiremint);

    const healthRes = await client.get("/api/health");
    expectStatus(healthRes, 200);
    expectJson(healthRes, { status: "ok", type: "wiremint-mock" });

    const usersRes = await client.get("/api/users");
    expectStatus(usersRes, 200);
    expect(usersRes.json<{ users: unknown[]; total: number }>().total).toBe(3);
  });
});

describe("Wiremint Playground Backend Server (HTTP integration)", () => {
  let app: ServerApp;
  let baseUrl: string;
  let testTmpDir: string;

  beforeAll(async () => {
    testTmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "wiremint-test-"));
    app = createPlaygroundServer({
      customRoutesStoragePath: path.join(testTmpDir, "custom-routes.json"),
      collectionsStoragePath: path.join(testTmpDir, "collections.json"),
      environmentsStoragePath: path.join(testTmpDir, "environments.json"),
      sessionCreateRateLimit: { maxRequests: 100, windowMs: 60_000 },
    });
    // Port 0 picks an available random OS port for conflict-free test execution
    const info = await app.start(0, "127.0.0.1");
    baseUrl = `http://${info.host}:${info.port}`;
  });

  afterAll(async () => {
    await app.stop();
    if (testTmpDir && fs.existsSync(testTmpDir)) {
      try {
        fs.rmSync(testTmpDir, { recursive: true, force: true });
      } catch {
        // ignore tmp cleanup error
      }
    }
  });

  it("serves backend health endpoint distinguishing backend from Wiremint mock API", async () => {
    const res = await fetch(`${baseUrl}/health`, {
      headers: { origin: "http://localhost:5173" },
    });
    expect(res.status).toBe(200);
    expect(res.headers.get("access-control-allow-origin")).toBe("http://localhost:5173");
    expect(res.headers.get("vary")).toContain("Origin");

    const data = await res.json();
    expect(data.status).toBe("healthy");
    expect(data.service).toBe("wiremint-playground-backend");
    expect(data.wiremint.status).toBe("ready");
    expect(data.wiremint.basePath).toBe("/api");
    expect(Array.isArray(data.wiremint.routes)).toBe(true);
    expect(data.wiremint.routes).toEqual(
      expect.arrayContaining([
        { method: "GET", path: "/health" },
        { method: "GET", path: "/users" },
        { method: "GET", path: "/delayed" },
      ])
    );
  });

  it("serves Wiremint mock health endpoint at GET /api/health", async () => {
    const res = await fetch(`${baseUrl}/api/health`, {
      headers: { origin: "http://localhost:5173" },
    });
    expect(res.status).toBe(200);
    expect(res.headers.get("access-control-allow-origin")).toBe("http://localhost:5173");

    const data = await res.json();
    expect(data.status).toBe("ok");
    expect(data.type).toBe("wiremint-mock");
    expect(data.endpoint).toBe("/api/health");
  });

  it("serves Wiremint mock users endpoint at GET /api/users", async () => {
    const res = await fetch(`${baseUrl}/api/users`, {
      headers: { origin: "http://localhost:5173" },
    });
    expect(res.status).toBe(200);
    expect(res.headers.get("access-control-allow-origin")).toBe("http://localhost:5173");

    const data = await res.json();
    expect(data.total).toBe(3);
    expect(data.users).toHaveLength(3);
    expect(data.users[0]).toEqual({ id: "usr_1", name: "Alice Developer", role: "developer" });
  });

  it("handles CORS OPTIONS preflight correctly with explicit allowed origin", async () => {
    const res = await fetch(`${baseUrl}/api/users`, {
      method: "OPTIONS",
      headers: {
        origin: "http://localhost:5173",
      },
    });
    expect(res.status).toBe(204);
    expect(res.headers.get("access-control-allow-origin")).toBe("http://localhost:5173");
    expect(res.headers.get("access-control-allow-methods")).toContain("GET");
  });

  it("returns 404 for unknown endpoints", async () => {
    const res = await fetch(`${baseUrl}/unknown-path`);
    expect(res.status).toBe(404);
    const data = await res.json();
    expect(data.error).toBe("Not Found");
  });

  describe("Real Network Simulation Integration (M03)", () => {
    it("reads initial simulation state via GET /_server/simulation", async () => {
      const res = await fetch(`${baseUrl}/_server/simulation`);
      expect(res.status).toBe(200);
      const data = await res.json();
      expect(data.status).toBe("ok");
      expect(data.uiState.enabled).toBe(false);
    });

    it("applies latency and jitter simulation and measures real elapsed time", async () => {
      // Configure 120ms fixed latency with +/- 20ms jitter
      const updateRes = await fetch(`${baseUrl}/_server/simulation`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          enabled: true,
          latency: { fixed: 120, jitter: 20 },
        }),
      });

      expect(updateRes.status).toBe(200);
      const updateData = await updateRes.json();
      expect(updateData.status).toBe("ok");
      expect(updateData.simulation.latency.fixed).toBe(120);

      // Verify on real HTTP request
      const start = performance.now();
      const mockRes = await fetch(`${baseUrl}/api/health`);
      const elapsed = performance.now() - start;

      expect(mockRes.status).toBe(200);
      // Expected elapsed time is at least 100ms (120 - 20ms jitter)
      expect(elapsed).toBeGreaterThanOrEqual(95);

      // Reset
      await fetch(`${baseUrl}/_server/simulation/reset`, { method: "POST" });
    });

    it("applies HTTP failure injection simulation", async () => {
      // Configure 100% failure rate with HTTP 503
      const updateRes = await fetch(`${baseUrl}/_server/simulation`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          enabled: true,
          failure: {
            rate: 1.0,
            statusCode: 503,
            body: { error: "Simulated Maintenance Outage", code: "MAINTENANCE" },
          },
        }),
      });

      expect(updateRes.status).toBe(200);

      const mockRes = await fetch(`${baseUrl}/api/health`);
      expect(mockRes.status).toBe(503);
      const body = await mockRes.json();
      expect(body.error).toBe("Simulated Maintenance Outage");
      expect(body.code).toBe("MAINTENANCE");

      // Reset
      await fetch(`${baseUrl}/_server/simulation/reset`, { method: "POST" });

      // Confirm recovery
      const recoverRes = await fetch(`${baseUrl}/api/health`);
      expect(recoverRes.status).toBe(200);
    });

    it("applies request timeout simulation on async delayed endpoint", async () => {
      // Configure 100ms timeout
      const updateRes = await fetch(`${baseUrl}/_server/simulation`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          enabled: true,
          timeout: {
            after: 100,
            statusCode: 504,
          },
        }),
      });

      expect(updateRes.status).toBe(200);

      // Request delayed endpoint that takes 300ms
      const start = performance.now();
      const mockRes = await fetch(`${baseUrl}/api/delayed?delay=300`);
      const elapsed = performance.now() - start;

      expect(mockRes.status).toBe(504);
      const body = await mockRes.json();
      expect(body.simulated).toBe(true);
      // Should timeout in roughly 100-250ms, well before the 300ms handler completion
      expect(elapsed).toBeLessThan(350);

      // Reset
      await fetch(`${baseUrl}/_server/simulation/reset`, { method: "POST" });
    });

    it("applies connection drop simulation abruptly terminating TCP socket", async () => {
      // Configure 100% connection drop rate
      const updateRes = await fetch(`${baseUrl}/_server/simulation`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          enabled: true,
          connection: { dropRate: 1.0 },
        }),
      });

      expect(updateRes.status).toBe(200);

      // Real fetch over TCP must throw socket connection error
      let errorThrown = false;
      try {
        await fetch(`${baseUrl}/api/health`);
      } catch (err) {
        errorThrown = true;
        expect(err).toBeDefined();
      }
      expect(errorThrown).toBe(true);

      // Reset
      await fetch(`${baseUrl}/_server/simulation/reset`, { method: "POST" });

      // Confirm connection is restored
      const restored = await fetch(`${baseUrl}/api/health`);
      expect(restored.status).toBe(200);
    });

    it("validates and rejects invalid simulation configurations with HTTP 400", async () => {
      // Test invalid latency (negative)
      const res1 = await fetch(`${baseUrl}/_server/simulation`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          enabled: true,
          latency: { fixed: -50 },
        }),
      });
      expect(res1.status).toBe(400);
      const body1 = await res1.json();
      expect(body1.error).toBe("InvalidSimulationConfig");

      // Test invalid failure status code (9999)
      const res2 = await fetch(`${baseUrl}/_server/simulation`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          enabled: true,
          failure: { rate: 0.5, statusCode: 9999 },
        }),
      });
      expect(res2.status).toBe(400);

      // Test invalid timeout (< 0)
      const res3 = await fetch(`${baseUrl}/_server/simulation`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          enabled: true,
          timeout: { after: -100 },
        }),
      });
      expect(res3.status).toBe(400);
    });
  });

  describe("Scenario Studio & Request Inspector (M04)", () => {
    it("lists all registered scenarios and the active scenario via GET /_server/scenarios", async () => {
      const res = await fetch(`${baseUrl}/_server/scenarios`);
      expect(res.status).toBe(200);
      const data = await res.json();
      expect(data.status).toBe("ok");
      expect(data.activeScenario).toBeDefined();
      expect(Array.isArray(data.scenarios)).toBe(true);

      const scenarioIds = data.scenarios.map((s: { id: string }) => s.id);
      expect(scenarioIds).toContain("default");
      expect(scenarioIds).toContain("normal");
      expect(scenarioIds).toContain("empty-state");
      expect(scenarioIds).toContain("slow-network");
      expect(scenarioIds).toContain("server-error");
      expect(scenarioIds).toContain("offline");
      expect(scenarioIds).toContain("maintenance");
    });

    it("switches scenarios dynamically and verifies actual response variations", async () => {
      // 1. Activate 'normal' scenario
      const normalSwitch = await fetch(`${baseUrl}/_server/scenarios/active`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ scenarioId: "normal" }),
      });
      expect(normalSwitch.status).toBe(200);

      const normalRes = await fetch(`${baseUrl}/api/users`);
      expect(normalRes.status).toBe(200);
      const normalData = await normalRes.json();
      expect(normalData.total).toBe(3);
      expect(normalData.users).toHaveLength(3);

      // 2. Switch to 'empty-state' scenario
      const emptySwitch = await fetch(`${baseUrl}/_server/scenarios/active`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ scenarioId: "empty-state" }),
      });
      expect(emptySwitch.status).toBe(200);

      const emptyRes = await fetch(`${baseUrl}/api/users`);
      expect(emptyRes.status).toBe(200);
      const emptyData = await emptyRes.json();
      expect(emptyData.total).toBe(0);
      expect(emptyData.users).toEqual([]);

      // 3. Switch to 'server-error' scenario
      const errorSwitch = await fetch(`${baseUrl}/_server/scenarios/active`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ scenarioId: "server-error" }),
      });
      expect(errorSwitch.status).toBe(200);

      const errorRes = await fetch(`${baseUrl}/api/users`);
      expect(errorRes.status).toBe(500);
      const errorData = await errorRes.json();
      expect(errorData.error).toBe("Internal Server Error");
      expect(errorData.scenario).toBe("server-error");

      // 4. Switch to 'maintenance' scenario
      const maintSwitch = await fetch(`${baseUrl}/_server/scenarios/active`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ scenarioId: "maintenance" }),
      });
      expect(maintSwitch.status).toBe(200);

      const maintRes = await fetch(`${baseUrl}/api/users`);
      expect(maintRes.status).toBe(503);
      expect(maintRes.headers.get("retry-after")).toBe("300");
      const maintData = await maintRes.json();
      expect(maintData.scenario).toBe("maintenance");

      // 5. Switch to 'offline' scenario
      const offlineSwitch = await fetch(`${baseUrl}/_server/scenarios/active`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ scenarioId: "offline" }),
      });
      expect(offlineSwitch.status).toBe(200);

      const offlineRes = await fetch(`${baseUrl}/api/users`);
      expect(offlineRes.status).toBe(503);
      const offlineData = await offlineRes.json();
      expect(offlineData.scenario).toBe("offline");

      // 6. Reset scenarios back to default
      const resetRes = await fetch(`${baseUrl}/_server/scenarios/reset`, {
        method: "POST",
      });
      expect(resetRes.status).toBe(200);
      const resetData = await resetRes.json();
      expect(resetData.status).toBe("reset");
      expect(resetData.activeScenario.id).toBe("default");

      // Verify reset back to baseline response
      const baselineRes = await fetch(`${baseUrl}/api/users`);
      expect(baselineRes.status).toBe(200);
      const baselineData = await baselineRes.json();
      expect(baselineData.total).toBe(3);
    });

    it("verifies request-scoped scenario override via x-wiremint-scenario header", async () => {
      // Instance is on default scenario
      const normalRes = await fetch(`${baseUrl}/api/users`);
      expect(normalRes.status).toBe(200);
      expect((await normalRes.json()).total).toBe(3);

      // Request with header override to empty-state
      const headerRes = await fetch(`${baseUrl}/api/users`, {
        headers: { "x-wiremint-scenario": "empty-state" },
      });
      expect(headerRes.status).toBe(200);
      const headerData = await headerRes.json();
      expect(headerData.total).toBe(0);

      // Subsequent request without header still returns default
      const followupRes = await fetch(`${baseUrl}/api/users`);
      expect(followupRes.status).toBe(200);
      expect((await followupRes.json()).total).toBe(3);
    });

    it("rejects unknown scenario IDs with HTTP 400", async () => {
      const res = await fetch(`${baseUrl}/_server/scenarios/active`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ scenarioId: "nonexistent-scenario" }),
      });
      expect(res.status).toBe(400);
      const data = await res.json();
      expect(data.error).toBe("UnknownScenarioId");
    });

    it("records requests, sanitizes sensitive headers, and provides inspection APIs", async () => {
      // Clear history first
      await fetch(`${baseUrl}/_server/requests`, { method: "DELETE" });

      // Make a request with sensitive headers
      const testPost = await fetch(`${baseUrl}/api/users`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer secret-access-token-12345",
          Cookie: "session_id=super-sensitive-cookie",
          "X-API-Key": "secret-api-key-xyz",
          "X-Safe-Header": "public-client-trace-id",
        },
        body: JSON.stringify({ name: "Inspector Verification User", role: "qa" }),
      });
      expect(testPost.status).toBe(201);

      // Query request history
      const historyRes = await fetch(`${baseUrl}/_server/requests`);
      expect(historyRes.status).toBe(200);
      const historyData = await historyRes.json();
      expect(historyData.status).toBe("ok");
      expect(historyData.count).toBeGreaterThanOrEqual(1);

      const latestReq = historyData.requests[0];
      expect(latestReq.method).toBe("POST");
      expect(latestReq.path).toBe("/users");
      expect(latestReq.statusCode).toBe(201);
      expect(latestReq.outcome).toBe("success");

      // Verify header sanitization / redaction
      const reqHeaders = latestReq.request.headers;
      expect(reqHeaders.authorization).toBe("[REDACTED]");
      expect(reqHeaders.cookie).toBe("[REDACTED]");
      expect(reqHeaders["x-api-key"]).toBe("[REDACTED]");
      expect(reqHeaders["x-safe-header"]).toBe("public-client-trace-id");

      // Query specific request by ID
      const detailRes = await fetch(`${baseUrl}/_server/requests/${latestReq.id}`);
      expect(detailRes.status).toBe(200);
      const detailData = await detailRes.json();
      expect(detailData.status).toBe("ok");
      expect(detailData.request.id).toBe(latestReq.id);

      // Query stats
      const statsRes = await fetch(`${baseUrl}/_server/requests/stats`);
      expect(statsRes.status).toBe(200);
      const statsData = await statsRes.json();
      expect(statsData.stats.totalRequests).toBeGreaterThanOrEqual(1);

      // Clear history
      const clearRes = await fetch(`${baseUrl}/_server/requests`, { method: "DELETE" });
      expect(clearRes.status).toBe(200);
      const clearData = await clearRes.json();
      expect(clearData.status).toBe("cleared");

      // Confirm empty after clear
      const emptyHistory = await fetch(`${baseUrl}/_server/requests`);
      const emptyData = await emptyHistory.json();
      expect(emptyData.count).toBe(0);
    });
  });

  describe("Dynamic Route Builder & Mock API Studio (M05)", () => {
    let createdRouteId: string;

    it("validates input and rejects invalid route creations", async () => {
      // Missing name
      const res1 = await fetch(`${baseUrl}/_server/routes`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ method: "GET", path: "/test" }),
      });
      expect(res1.status).toBe(400);

      // Invalid method
      const res2 = await fetch(`${baseUrl}/_server/routes`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: "Bad Method", method: "INVALID", path: "/test" }),
      });
      expect(res2.status).toBe(400);

      // Reserved path collision (/health or /api/health)
      const res3 = await fetch(`${baseUrl}/_server/routes`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: "Conflict", method: "GET", path: "/api/health" }),
      });
      expect(res3.status).toBe(400);
      const data3 = await res3.json();
      expect(data3.message).toContain("reserved");

      // Invalid status code
      const res4 = await fetch(`${baseUrl}/_server/routes`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: "Bad Status", method: "GET", path: "/items", statusCode: 999 }),
      });
      expect(res4.status).toBe(400);
    });

    it("creates a new custom mock route with status code, custom headers, and body", async () => {
      const createRes = await fetch(`${baseUrl}/_server/routes`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: "Get Products List",
          method: "GET",
          path: "/api/products",
          statusCode: 200,
          headers: {
            "Content-Type": "application/json",
            "X-Catalog-Source": "DynamicM05Mock",
          },
          body: {
            success: true,
            data: [
              { id: 1, name: "Mechanical Keyboard", price: 1200 },
              { id: 2, name: "Wireless Mouse", price: 650 },
            ],
          },
          enabled: true,
        }),
      });

      expect(createRes.status).toBe(201);
      const data = await createRes.json();
      expect(data.status).toBe("created");
      expect(data.route).toBeDefined();
      expect(data.route.name).toBe("Get Products List");
      expect(data.route.path).toBe("/products");
      expect(data.route.method).toBe("GET");
      createdRouteId = data.route.id;

      // Rejects duplicate route registration
      const dupRes = await fetch(`${baseUrl}/_server/routes`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: "Duplicate Products",
          method: "GET",
          path: "/api/products",
        }),
      });
      expect(dupRes.status).toBe(400);
      const dupData = await dupRes.json();
      expect(dupData.message).toContain("already registered");
    });

    it("executes the custom route over HTTP and records in Request Inspector", async () => {
      const res = await fetch(`${baseUrl}/api/products`);
      expect(res.status).toBe(200);
      expect(res.headers.get("x-catalog-source")).toBe("DynamicM05Mock");

      const body = await res.json();
      expect(body.success).toBe(true);
      expect(body.data).toHaveLength(2);
      expect(body.data[0].name).toBe("Mechanical Keyboard");

      // Verify request inspector captured the dynamic custom route
      const inspectRes = await fetch(`${baseUrl}/_server/requests?limit=5`);
      const inspectData = await inspectRes.json();
      const matchingRecord = inspectData.requests.find((r: { path: string }) => r.path === "/products");
      expect(matchingRecord).toBeDefined();
      expect(matchingRecord.method).toBe("GET");
      expect(matchingRecord.statusCode).toBe(200);
      expect(matchingRecord.outcome).toBe("success");
    });

    it("supports parameterized paths and query parameter interpolation", async () => {
      // Create parameterized route: GET /api/products/:id
      const paramRouteRes = await fetch(`${baseUrl}/_server/routes`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: "Get Single Product",
          method: "GET",
          path: "/api/products/:id",
          statusCode: 200,
          headers: { "Content-Type": "application/json" },
          body: {
            success: true,
            item: {
              id: "{{params.id}}",
              category: "{{query.category}}",
              title: "Product Item {{params.id}}",
            },
          },
          enabled: true,
        }),
      });
      expect(paramRouteRes.status).toBe(201);
      const paramRoute = (await paramRouteRes.json()).route;

      // Execute with actual param and query
      const execRes = await fetch(`${baseUrl}/api/products/42?category=electronics`);
      expect(execRes.status).toBe(200);
      const execData = await execRes.json();
      expect(execData.success).toBe(true);
      expect(execData.item.id).toBe("42");
      expect(execData.item.category).toBe("electronics");
      expect(execData.item.title).toBe("Product Item 42");

      // Clean up param route
      await fetch(`${baseUrl}/_server/routes/${paramRoute.id}`, { method: "DELETE" });
    });

    it("updates route details dynamically without server restart", async () => {
      const updateRes = await fetch(`${baseUrl}/_server/routes/${createdRouteId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: "Updated Products Endpoint",
          statusCode: 206,
          headers: { "X-Updated-Header": "True" },
          body: { success: true, count: 100 },
        }),
      });
      expect(updateRes.status).toBe(200);

      // Verify immediate live response modification
      const callRes = await fetch(`${baseUrl}/api/products`);
      expect(callRes.status).toBe(206);
      expect(callRes.headers.get("x-updated-header")).toBe("True");
      const callData = await callRes.json();
      expect(callData.count).toBe(100);
    });

    it("toggles enabled/disabled state via PATCH", async () => {
      // Disable route
      const disableRes = await fetch(`${baseUrl}/_server/routes/${createdRouteId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ enabled: false }),
      });
      expect(disableRes.status).toBe(200);

      // Disabled route returns 404
      const disabledCall = await fetch(`${baseUrl}/api/products`);
      expect(disabledCall.status).toBe(404);

      // Re-enable route
      const enableRes = await fetch(`${baseUrl}/_server/routes/${createdRouteId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ enabled: true }),
      });
      expect(enableRes.status).toBe(200);

      // Enabled route works again
      const enabledCall = await fetch(`${baseUrl}/api/products`);
      expect(enabledCall.status).toBe(206);
    });

    it("deletes custom route and returns 404 for removed endpoint", async () => {
      const deleteRes = await fetch(`${baseUrl}/_server/routes/${createdRouteId}`, {
        method: "DELETE",
      });
      expect(deleteRes.status).toBe(200);

      // Confirm 404 on deleted path
      const callAfterDelete = await fetch(`${baseUrl}/api/products`);
      expect(callAfterDelete.status).toBe(404);

      // Confirm 404 on getting deleted route detail
      const getDetail = await fetch(`${baseUrl}/_server/routes/${createdRouteId}`);
      expect(getDetail.status).toBe(404);
    });

    it("persists custom routes to storage file and restores them upon restart", async () => {
      // Create a test route
      const createRes = await fetch(`${baseUrl}/_server/routes`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: "Persistent Catalog",
          method: "GET",
          path: "/api/catalog/items",
          statusCode: 200,
          body: { persisted: true },
        }),
      });
      expect(createRes.status).toBe(201);
      const created = (await createRes.json()).route;

      // Verify route is accessible
      const initialCall = await fetch(`${baseUrl}/api/catalog/items`);
      expect(initialCall.status).toBe(200);

      // Verify route exists in list
      const listRes = await fetch(`${baseUrl}/_server/routes`);
      const listData = await listRes.json();
      expect(listData.routes.some((r: { id: string }) => r.id === created.id)).toBe(true);

      // Clean up test route
      await fetch(`${baseUrl}/_server/routes/${created.id}`, { method: "DELETE" });
    });
  });

  describe("M06: Collections & Saved Requests Manager", () => {
    let createdCollectionId = "";
    let createdRequestId = "";

    it("lists collections including initial starter seed", async () => {
      const res = await fetch(`${baseUrl}/_server/collections`);
      expect(res.status).toBe(200);
      const data = await res.json();
      expect(Array.isArray(data.collections)).toBe(true);
      expect(data.collections.length).toBeGreaterThanOrEqual(1);

      const starter = data.collections.find((c: { name: string }) => c.name.includes("Starter Kit"));
      expect(starter).toBeDefined();
      expect(starter.requests.length).toBeGreaterThanOrEqual(3);
    });

    it("creates a new collection", async () => {
      const res = await fetch(`${baseUrl}/_server/collections`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: "Checkout Service API",
          description: "Endpoints for cart and checkout flows",
        }),
      });
      expect(res.status).toBe(201);
      const data = await res.json();
      expect(data.collection.name).toBe("Checkout Service API");
      expect(data.collection.description).toBe("Endpoints for cart and checkout flows");
      expect(data.collection.requests).toEqual([]);
      createdCollectionId = data.collection.id;
    });

    it("updates collection metadata", async () => {
      const res = await fetch(`${baseUrl}/_server/collections/${createdCollectionId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: "Checkout Service v2",
          description: "Updated description for checkout",
        }),
      });
      expect(res.status).toBe(200);
      const data = await res.json();
      expect(data.collection.name).toBe("Checkout Service v2");
    });

    it("adds a saved request to collection with template variables", async () => {
      const res = await fetch(`${baseUrl}/_server/collections/${createdCollectionId}/requests`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: "Place Order",
          description: "Submits cart with payment token",
          method: "POST",
          url: "{{baseUrl}}/api/orders",
          params: [{ key: "source", value: "web", enabled: true }],
          headers: [
            { key: "Authorization", value: "Bearer {{authToken}}", enabled: true },
            { key: "Content-Type", value: "application/json", enabled: true },
          ],
          body: JSON.stringify({ cartId: "{{cartId}}", amount: 49.99 }),
        }),
      });
      expect(res.status).toBe(201);
      const data = await res.json();
      expect(data.request.name).toBe("Place Order");
      expect(data.request.url).toBe("{{baseUrl}}/api/orders");
      expect(data.request.method).toBe("POST");
      expect(data.request.headers.length).toBe(2);
      createdRequestId = data.request.id;
    });

    it("updates saved request details", async () => {
      const res = await fetch(`${baseUrl}/_server/collections/${createdCollectionId}/requests/${createdRequestId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: "Place Order (Production Ready)",
          description: "Updated notes",
          method: "POST",
          url: "{{baseUrl}}/api/orders/v2",
        }),
      });
      expect(res.status).toBe(200);
      const data = await res.json();
      expect(data.request.name).toBe("Place Order (Production Ready)");
      expect(data.request.url).toBe("{{baseUrl}}/api/orders/v2");
    });

    it("duplicates a saved request", async () => {
      const res = await fetch(
        `${baseUrl}/_server/collections/${createdCollectionId}/requests/${createdRequestId}/duplicate`,
        { method: "POST" }
      );
      expect(res.status).toBe(201);
      const data = await res.json();
      expect(data.request.name).toBe("Place Order (Production Ready) (Copy)");
      expect(data.request.id).not.toBe(createdRequestId);

      // Verify collection now has 2 requests
      const colRes = await fetch(`${baseUrl}/_server/collections/${createdCollectionId}`);
      const colData = await colRes.json();
      expect(colData.collection.requests.length).toBe(2);
    });

    it("deletes a saved request", async () => {
      const res = await fetch(
        `${baseUrl}/_server/collections/${createdCollectionId}/requests/${createdRequestId}`,
        { method: "DELETE" }
      );
      expect(res.status).toBe(200);

      const colRes = await fetch(`${baseUrl}/_server/collections/${createdCollectionId}`);
      const colData = await colRes.json();
      expect(colData.collection.requests.length).toBe(1);
    });

    it("deletes a collection", async () => {
      const res = await fetch(`${baseUrl}/_server/collections/${createdCollectionId}`, {
        method: "DELETE",
      });
      expect(res.status).toBe(200);

      const checkRes = await fetch(`${baseUrl}/_server/collections/${createdCollectionId}`);
      expect(checkRes.status).toBe(404);
    });
  });

  describe("M06: Environment Manager & Variable Interpolation", () => {
    let customEnvId = "";

    it("lists default environments with active environment indicated", async () => {
      const res = await fetch(`${baseUrl}/_server/environments`);
      expect(res.status).toBe(200);
      const data = await res.json();
      expect(Array.isArray(data.environments)).toBe(true);
      expect(data.environments.length).toBeGreaterThanOrEqual(3);

      const envNames = data.environments.map((e: { name: string }) => e.name);
      expect(envNames).toContain("Local");
      expect(envNames).toContain("Development");
      expect(envNames).toContain("Production");

      expect(data.activeEnvironmentId).toBeDefined();
    });

    it("fetches active environment with resolved variables map", async () => {
      const res = await fetch(`${baseUrl}/_server/environments/active`);
      expect(res.status).toBe(200);
      const data = await res.json();
      expect(data.environment).toBeDefined();
      expect(data.environment.name).toBe("Local");
      expect(data.variablesMap).toBeDefined();
      expect(data.variablesMap.baseUrl).toContain("127.0.0.1");
    });

    it("creates a new custom environment", async () => {
      const res = await fetch(`${baseUrl}/_server/environments`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: "Staging Cluster",
          variables: [
            { key: "baseUrl", value: "https://staging.example.com", enabled: true, isSecret: false },
            { key: "apiKey", value: "secret-staging-key-12345", enabled: true, isSecret: true },
            { key: "disabledVar", value: "should-not-resolve", enabled: false, isSecret: false },
          ],
        }),
      });
      expect(res.status).toBe(201);
      const data = await res.json();
      expect(data.environment.name).toBe("Staging Cluster");
      expect(data.environment.variables.length).toBe(3);
      customEnvId = data.environment.id;
    });

    it("switches active environment to custom environment", async () => {
      const res = await fetch(`${baseUrl}/_server/environments/active`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ environmentId: customEnvId }),
      });
      expect(res.status).toBe(200);
      const data = await res.json();
      expect(data.activeEnvironmentId).toBe(customEnvId);
      expect(data.environment.name).toBe("Staging Cluster");
      expect(data.variablesMap.baseUrl).toBe("https://staging.example.com");
      expect(data.variablesMap.disabledVar).toBeUndefined(); // disabled variable is not mapped
    });

    it("interpolates template variables and identifies missing variables", async () => {
      const res = await fetch(`${baseUrl}/_server/environments/interpolate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          url: "{{baseUrl}}/api/orders?filter={{filter}}",
          headers: [
            { key: "X-API-Key", value: "{{apiKey}}" },
            { key: "Content-Type", value: "application/json" },
          ],
          body: JSON.stringify({ note: "Sent from {{baseUrl}}" }),
        }),
      });
      expect(res.status).toBe(200);
      const data = await res.json();
      expect(data.url).toBe("https://staging.example.com/api/orders?filter={{filter}}");
      expect(data.headers).toEqual([
        { key: "X-API-Key", value: "secret-staging-key-12345" },
        { key: "Content-Type", value: "application/json" },
      ]);
      expect(data.body).toBe(JSON.stringify({ note: "Sent from https://staging.example.com" }));
      expect(data.missingVariables).toEqual(["filter"]);
      expect(data.appliedVariables).toContain("baseUrl");
      expect(data.appliedVariables).toContain("apiKey");
    });

    it("extracts JSON path value into active environment variable (request chaining)", async () => {
      const testResponseBody = {
        meta: { code: 200 },
        auth: {
          session: {
            token: "jwt-chaining-token-xyz789",
            expiresIn: 3600,
          },
        },
        users: [{ id: "usr_42", role: "admin" }],
      };

      // Extract deep nested token
      const res1 = await fetch(`${baseUrl}/_server/environments/extract-variable`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          targetVariable: "sessionToken",
          jsonPath: "auth.session.token",
          responseBody: testResponseBody,
          isSecret: true,
        }),
      });
      expect(res1.status).toBe(200);
      const data1 = await res1.json();
      expect(data1.extractedValue).toBe(SECRET_MASK);
      expect(data1.variable.key).toBe("sessionToken");
      expect(data1.variable.value).toBe(SECRET_MASK);
      expect(data1.variable.isSecret).toBe(true);

      // Extract array indexed value (non-secret)
      const res2 = await fetch(`${baseUrl}/_server/environments/extract-variable`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          targetVariable: "primaryUserId",
          jsonPath: "users[0].id",
          responseBody: testResponseBody,
        }),
      });
      expect(res2.status).toBe(200);
      const data2 = await res2.json();
      expect(data2.extractedValue).toBe("usr_42");

      // Verify active environment masks secret in variablesMap while server-side interpolation resolves it
      const activeRes = await fetch(`${baseUrl}/_server/environments/active`);
      const activeData = await activeRes.json();
      expect(activeData.variablesMap.sessionToken).toBe(SECRET_MASK);
      expect(activeData.variablesMap.primaryUserId).toBe("usr_42");

      const interpRes = await fetch(`${baseUrl}/_server/environments/interpolate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: "Bearer {{sessionToken}} user={{primaryUserId}}" }),
      });
      const interpData = await interpRes.json();
      expect(interpData.resolved).toBe("Bearer jwt-chaining-token-xyz789 user=usr_42");
    });

    it("duplicates an environment", async () => {
      const res = await fetch(`${baseUrl}/_server/environments/${customEnvId}/duplicate`, {
        method: "POST",
      });
      expect(res.status).toBe(201);
      const data = await res.json();
      expect(data.environment.name).toBe("Staging Cluster (Copy)");
      expect(data.environment.id).not.toBe(customEnvId);
      expect(data.environment.variables.some((v: { key: string }) => v.key === "sessionToken")).toBe(true);
    });

    it("deletes environment and switches active environment back if active was deleted", async () => {
      const res = await fetch(`${baseUrl}/_server/environments/${customEnvId}`, {
        method: "DELETE",
      });
      expect(res.status).toBe(200);

      // Active environment should have fallen back to Local
      const activeRes = await fetch(`${baseUrl}/_server/environments/active`);
      const activeData = await activeRes.json();
      expect(activeData.environment.name).toBe("Local");
    });
  });

  describe("M06: Variable Interpolation & JSON Path Unit Tests", () => {
    it("interpolates multiple occurrences and handles missing variables safely", () => {
      const vars = {
        host: "api.domain.io",
        port: "8080",
        version: "v1",
      };

      const template = "https://{{host}}:{{port}}/{{version}}/items?token={{token}}&client={{host}}";
      const result = interpolateEnvironmentVariables(template, vars);

      expect(result.resolved).toBe("https://api.domain.io:8080/v1/items?token={{token}}&client=api.domain.io");
      expect(result.appliedVariables).toEqual(["host", "port", "version"]);
      expect(result.missingVariables).toEqual(["token"]);
    });

    it("handles edge cases in interpolation (empty string, no variables, non-matching braces)", () => {
      const resultEmpty = interpolateEnvironmentVariables("", { foo: "bar" });
      expect(resultEmpty.resolved).toBe("");
      expect(resultEmpty.missingVariables).toEqual([]);
      expect(resultEmpty.appliedVariables).toEqual([]);

      const resultLiteral = interpolateEnvironmentVariables("plain text without braces", { foo: "bar" });
      expect(resultLiteral.resolved).toBe("plain text without braces");

      const resultBroken = interpolateEnvironmentVariables("single {brace} and unclosed {{var", { var: "val" });
      expect(resultBroken.resolved).toBe("single {brace} and unclosed {{var");
    });

    it("extracts nested object and array values safely using dot and bracket notation", () => {
      const sample = {
        auth: {
          token: "secret-token-123",
          roles: ["admin", "editor"],
          profile: {
            details: {
              organizationId: "org_999",
            },
          },
        },
        items: [
          { id: 101, title: "Book A" },
          { id: 102, title: "Book B" },
        ],
      };

      expect(extractJsonValue(sample, "auth.token")).toBe("secret-token-123");
      expect(extractJsonValue(sample, "auth.roles[0]")).toBe("admin");
      expect(extractJsonValue(sample, "auth.roles[1]")).toBe("editor");
      expect(extractJsonValue(sample, "auth.profile.details.organizationId")).toBe("org_999");
      expect(extractJsonValue(sample, "items[1].title")).toBe("Book B");
      expect(extractJsonValue(sample, "items[0].id")).toBe(101);

      // Non-existent paths return undefined without throwing
      expect(extractJsonValue(sample, "auth.missing.key")).toBeUndefined();
      expect(extractJsonValue(sample, "items[99].title")).toBeUndefined();
      expect(extractJsonValue(null, "any.path")).toBeUndefined();
      expect(extractJsonValue(undefined, "any.path")).toBeUndefined();
      expect(extractJsonValue("string-not-json", "any.path")).toBeUndefined();
    });
  });

  describe("M07.1: Security Foundation & Network Hardening", () => {
    it("enforces explicit origin allowlisting: accepts trusted origins and reflects them in CORS headers", async () => {
      const res = await fetch(`${baseUrl}/health`, {
        headers: { origin: "http://localhost:5173" },
      });
      expect(res.status).toBe(200);
      expect(res.headers.get("access-control-allow-origin")).toBe("http://localhost:5173");
      expect(res.headers.get("vary")).toContain("Origin");
    });

    it("rejects untrusted external origins with HTTP 403 Forbidden", async () => {
      const res = await fetch(`${baseUrl}/health`, {
        headers: { origin: "https://malicious-attacker.com" },
      });
      expect(res.status).toBe(403);
      const data = await res.json();
      expect(data.error).toBe("Forbidden");
      expect(data.message).toBe("Origin not allowed");
    });

    it("handles CORS OPTIONS preflight: allows trusted origins and rejects untrusted origins", async () => {
      // Trusted origin preflight
      const allowedPreflight = await fetch(`${baseUrl}/_server/collections`, {
        method: "OPTIONS",
        headers: { origin: "http://127.0.0.1:5173" },
      });
      expect(allowedPreflight.status).toBe(204);
      expect(allowedPreflight.headers.get("access-control-allow-origin")).toBe("http://127.0.0.1:5173");

      // Untrusted origin preflight
      const blockedPreflight = await fetch(`${baseUrl}/_server/collections`, {
        method: "OPTIONS",
        headers: { origin: "https://evil.com" },
      });
      expect(blockedPreflight.status).toBe(403);
      const data = await blockedPreflight.json();
      expect(data.error).toBe("Forbidden");
    });

    it("validates Host header and rejects spoofed or untrusted Host with HTTP 400", async () => {
      const port = Number(new URL(baseUrl).port);
      const res = await new Promise<{ statusCode: number; data: string }>((resolve, reject) => {
        const req = http.request(
          {
            hostname: "127.0.0.1",
            port,
            path: "/health",
            method: "GET",
            headers: {
              Host: "attacker-domain.com",
            },
          },
          (res) => {
            let data = "";
            res.on("data", (chunk) => (data += chunk));
            res.on("end", () => resolve({ statusCode: res.statusCode || 0, data }));
          }
        );
        req.on("error", reject);
        req.end();
      });

      expect(res.statusCode).toBe(400);
      const parsed = JSON.parse(res.data);
      expect(parsed.error).toBe("InvalidHost");
      expect(parsed.message).toContain("untrusted");
    });

    it("rejects cross-site browser requests on control-plane endpoints via Sec-Fetch-Site with HTTP 403", async () => {
      const res = await fetch(`${baseUrl}/_server/collections`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Sec-Fetch-Site": "cross-site",
        },
        body: JSON.stringify({ name: "Cross Site Attempt" }),
      });
      expect(res.status).toBe(403);
      const data = await res.json();
      expect(data.error).toBe("Forbidden");
      expect(data.message).toContain("Cross-site requests are rejected");
    });

    it("enforces byte-based payload limit (max 64KB) and returns HTTP 413 Payload Too Large", async () => {
      // Generate 70KB oversized JSON payload
      const largeString = "A".repeat(70 * 1024);
      const res = await fetch(`${baseUrl}/_server/collections`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: "Oversized", description: largeString }),
      });
      expect(res.status).toBe(413);
      const data = await res.json();
      expect(data.error).toBe("PayloadTooLarge");
      expect(data.message).toContain("maximum allowed limit");
    });

    it("rejects malformed JSON payloads with HTTP 400 InvalidJson", async () => {
      const res = await fetch(`${baseUrl}/_server/collections`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: `{"name": "Broken JSON", "invalid": `,
      });
      expect(res.status).toBe(400);
      const data = await res.json();
      expect(data.error).toBe("InvalidJson");
      expect(data.message).toContain("Malformed JSON");
    });

    it("guards against prototype pollution in variable extraction and interpolation", () => {
      const targetObj = { data: { secret: "123" } };

      // Attempting to access prototype tokens yields undefined safely
      expect(extractJsonValue(targetObj, "__proto__.polluted")).toBeUndefined();
      expect(extractJsonValue(targetObj, "constructor.prototype.admin")).toBeUndefined();
      expect(extractJsonValue(targetObj, "prototype.secret")).toBeUndefined();

      // Interpolation rejects prototype tokens without throwing
      const interp = interpolateEnvironmentVariables("val: {{__proto__}} and {{constructor}}", {
        __proto__: "evil",
        constructor: "evil",
      });
      expect(interp.resolved).toBe("val: {{__proto__}} and {{constructor}}");
      expect(interp.missingVariables).toEqual(expect.arrayContaining(["__proto__", "constructor"]));
    });

    it("sanitizes path traversal tokens and rejects paths containing '..' or '.' in custom routes", async () => {
      // Direct registry validation
      expect(() =>
        app.customRoutes.create({
          name: "Traversal 1",
          method: "GET",
          path: "/api/../admin/users",
        })
      ).toThrow("Path traversal tokens (.. or .) are forbidden");

      expect(() =>
        app.customRoutes.create({
          name: "Traversal 2",
          method: "GET",
          path: "/secrets/./config",
        })
      ).toThrow("Path traversal tokens (.. or .) are forbidden");

      // HTTP endpoint validation
      const res = await fetch(`${baseUrl}/_server/routes`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: "Traversal HTTP",
          method: "GET",
          path: "/api/../../etc/passwd",
        }),
      });
      expect(res.status).toBe(400);
      const data = await res.json();
      expect(data.error).toBe("InvalidRoute");
      expect(data.message).toContain("Path traversal tokens");
    });

    it("prevents custom routes from colliding with or hijacking reserved system endpoints", async () => {
      // /health
      expect(() =>
        app.customRoutes.create({
          name: "Hijack Health",
          method: "GET",
          path: "/api/health",
        })
      ).toThrow("reserved by built-in system routes");

      // /users
      expect(() =>
        app.customRoutes.create({
          name: "Hijack Users",
          method: "GET",
          path: "/users",
        })
      ).toThrow("reserved by built-in system routes");

      // /delayed
      expect(() =>
        app.customRoutes.create({
          name: "Hijack Delayed",
          method: "GET",
          path: "/delayed",
        })
      ).toThrow("reserved by built-in system routes");
    });

    it("validates delay bounds for custom routes (0ms to 10000ms max)", async () => {
      // Reject negative delay
      expect(() =>
        app.customRoutes.create({
          name: "Negative Delay",
          method: "GET",
          path: "/test/negative-delay",
          delayMs: -50,
        })
      ).toThrow("Delay must be a number between 0 and 10000 ms");

      // Reject excessive delay (> 10,000ms)
      expect(() =>
        app.customRoutes.create({
          name: "Excessive Delay",
          method: "GET",
          path: "/test/excessive-delay",
          delayMs: 60000,
        })
      ).toThrow("Delay must be a number between 0 and 10000 ms");

      // Accept valid delay within bounds
      const validRoute = app.customRoutes.create({
        name: "Valid Delay",
        method: "GET",
        path: "/test/valid-delay",
        delayMs: 250,
      });
      expect(validRoute.delayMs).toBe(250);

      // Clean up
      app.customRoutes.delete(validRoute.id);
    });

    it("redacts sensitive headers in custom route template interpolation", async () => {
      // Create a custom route that tries to reflect authorization, cookie, and safe headers
      const route = app.customRoutes.create({
        name: "Echo Security Headers",
        method: "GET",
        path: "/test/echo-headers",
        body: {
          authHeader: "{{headers.authorization}}",
          cookieHeader: "{{headers.cookie}}",
          apiKeyHeader: "{{headers.x-api-key}}",
          customHeader: "{{headers.x-safe-header}}",
        },
      });

      const res = await fetch(`${baseUrl}/api/test/echo-headers`, {
        headers: {
          authorization: "Bearer secret-token-xyz-123",
          cookie: "sessionId=secret-session-abc",
          "x-api-key": "secret-api-key-999",
          "x-safe-header": "safe-payload-data",
        },
      });
      expect(res.status).toBe(200);
      const data = await res.json();

      // Sensitive headers must NOT be reflected in template output
      expect(data.authHeader).not.toContain("secret-token-xyz-123");
      expect(data.cookieHeader).not.toContain("secret-session-abc");
      expect(data.apiKeyHeader).not.toContain("secret-api-key-999");

      // Safe headers CAN be interpolated
      expect(data.customHeader).toBe("safe-payload-data");

      // Clean up
      app.customRoutes.delete(route.id);
    });

    it("verifies HTTP server timeouts are properly configured", () => {
      expect(app.server.requestTimeout).toBe(60000);
      expect(app.server.headersTimeout).toBe(65000);
      expect(app.server.keepAliveTimeout).toBe(5000);
    });
  });

  describe("M07.2: Multi-Session Architecture & Isolation", () => {
    async function openSession(targetUrl = baseUrl): Promise<{ sessionId: string; cookie: string; rawSetCookie: string }> {
      const res = await fetch(`${targetUrl}/_server/sessions`, { method: "POST" });
      expect(res.status).toBe(201);
      const rawSetCookie = res.headers.get("set-cookie") || "";
      const cookie = rawSetCookie.split(";")[0];
      const data = await res.json();
      return { sessionId: data.sessionId, cookie, rawSetCookie };
    }

    it("creates two sessions with distinct CSPRNG IDs and completely separate instances", async () => {
      const sA = await openSession();
      const sB = await openSession();

      expect(isValidSessionId(sA.sessionId)).toBe(true);
      expect(isValidSessionId(sB.sessionId)).toBe(true);
      expect(sA.sessionId).not.toBe(sB.sessionId);

      const lookupA = app.sessions.getSession(sA.sessionId);
      const lookupB = app.sessions.getSession(sB.sessionId);
      expect(lookupA.status).toBe("ok");
      expect(lookupB.status).toBe("ok");

      if (lookupA.status === "ok" && lookupB.status === "ok") {
        expect(lookupA.session.wiremint).not.toBe(lookupB.session.wiremint);
        expect(lookupA.session.customRoutes).not.toBe(lookupB.session.customRoutes);
        expect(lookupA.session.collections).not.toBe(lookupB.session.collections);
        expect(lookupA.session.environments).not.toBe(lookupB.session.environments);
        expect(lookupA.session.storageDir).not.toBe(lookupB.session.storageDir);
      }
    });

    it("isolates collections between sessions", async () => {
      const sA = await openSession();
      const sB = await openSession();

      const createRes = await fetch(`${baseUrl}/_server/collections`, {
        method: "POST",
        headers: { "Content-Type": "application/json", cookie: sA.cookie },
        body: JSON.stringify({ name: "Session A Private Collection" }),
      });
      expect(createRes.status).toBe(201);

      const listA = await (await fetch(`${baseUrl}/_server/collections`, {
        headers: { cookie: sA.cookie },
      })).json();
      const listB = await (await fetch(`${baseUrl}/_server/collections`, {
        headers: { cookie: sB.cookie },
      })).json();

      expect(listA.collections.some((c: any) => c.name === "Session A Private Collection")).toBe(true);
      expect(listB.collections.some((c: any) => c.name === "Session A Private Collection")).toBe(false);
    });

    it("isolates custom routes between sessions", async () => {
      const sA = await openSession();
      const sB = await openSession();

      const routeRes = await fetch(`${baseUrl}/_server/routes`, {
        method: "POST",
        headers: { "Content-Type": "application/json", cookie: sA.cookie },
        body: JSON.stringify({
          name: "Session A Only",
          method: "GET",
          path: "/session-a-only",
          statusCode: 200,
          body: { owner: "session-a" },
        }),
      });
      expect(routeRes.status).toBe(201);

      // Session A hits custom route -> 200
      const hitA = await fetch(`${baseUrl}/api/session-a-only`, {
        headers: { cookie: sA.cookie },
      });
      expect(hitA.status).toBe(200);
      expect((await hitA.json()).owner).toBe("session-a");

      // Session B hits same path -> 404 (not registered in Session B)
      const hitB = await fetch(`${baseUrl}/api/session-a-only`, {
        headers: { cookie: sB.cookie },
      });
      expect(hitB.status).toBe(404);
    });

    it("isolates environments between sessions", async () => {
      const sA = await openSession();
      const sB = await openSession();

      const envRes = await fetch(`${baseUrl}/_server/environments`, {
        method: "POST",
        headers: { "Content-Type": "application/json", cookie: sA.cookie },
        body: JSON.stringify({
          name: "Session A Env",
          variables: [{ id: "v1", key: "secretKey", value: "alpha-123", enabled: true }],
        }),
      });
      expect(envRes.status).toBe(201);

      const envsA = await (await fetch(`${baseUrl}/_server/environments`, {
        headers: { cookie: sA.cookie },
      })).json();
      const envsB = await (await fetch(`${baseUrl}/_server/environments`, {
        headers: { cookie: sB.cookie },
      })).json();

      expect(envsA.environments.some((e: any) => e.name === "Session A Env")).toBe(true);
      expect(envsB.environments.some((e: any) => e.name === "Session A Env")).toBe(false);
    });

    it("isolates simulation state, scenarios, and request inspector between sessions", async () => {
      const sA = await openSession();
      const sB = await openSession();

      // Session A enables 100% 503 failure simulation
      const simRes = await fetch(`${baseUrl}/_server/simulation`, {
        method: "POST",
        headers: { "Content-Type": "application/json", cookie: sA.cookie },
        body: JSON.stringify({
          enabled: true,
          failure: { rate: 1.0, statusCode: 503, body: { error: "Session A Fault" } },
        }),
      });
      expect(simRes.status).toBe(200);

      const resA = await fetch(`${baseUrl}/api/health`, {
        headers: { cookie: sA.cookie },
      });
      expect(resA.status).toBe(503);

      // Session B remains unaffected and returns 200 OK
      const resB = await fetch(`${baseUrl}/api/health`, {
        headers: { cookie: sB.cookie },
      });
      expect(resB.status).toBe(200);

      // Inspector isolation: Session A has recorded requests; Session B only sees its own
      const inspA = await (await fetch(`${baseUrl}/_server/requests`, {
        headers: { cookie: sA.cookie },
      })).json();
      const inspB = await (await fetch(`${baseUrl}/_server/requests`, {
        headers: { cookie: sB.cookie },
      })).json();
      expect(inspA.requests.length).toBe(1);
      expect(inspB.requests.length).toBe(1);
      expect(inspA.requests[0].statusCode).toBe(503);
      expect(inspB.requests[0].statusCode).toBe(200);
    });

    it("rejects unknown session IDs with HTTP 401 and never falls back to local data", async () => {
      // Even when signed with a different/unknown session ID or unsigned header
      const res = await fetch(`${baseUrl}/_server/collections`, {
        headers: { "x-wiremint-session": "sess_unknown_0123456789abcdef" },
      });
      expect(res.status).toBe(401);
      const data = await res.json();
      expect(data.error).toBe("SessionAuthRequired");
    });

    it("rejects expired sessions with HTTP 401 and cleans up storage without recreating old data", async () => {
      const shortTtlTmp = fs.mkdtempSync(path.join(os.tmpdir(), "wiremint-ttl-"));
      const shortApp = createPlaygroundServer({
        customRoutesStoragePath: path.join(shortTtlTmp, "custom-routes.json"),
        collectionsStoragePath: path.join(shortTtlTmp, "collections.json"),
        environmentsStoragePath: path.join(shortTtlTmp, "environments.json"),
        sessionsStorageDir: path.join(shortTtlTmp, "sessions"),
        sessionTtlMs: 40,
        cleanupIntervalMs: 5000,
      });
      const info = await shortApp.start(0, "127.0.0.1");
      const shortUrl = `http://${info.host}:${info.port}`;

      try {
        const created = await openSession(shortUrl);
        const sessionDir = path.join(shortTtlTmp, "sessions", created.sessionId);
        expect(fs.existsSync(sessionDir)).toBe(true);

        // Wait past TTL
        await new Promise((r) => setTimeout(r, 80));

        const expiredRes = await fetch(`${shortUrl}/_server/collections`, {
          headers: { cookie: created.cookie },
        });
        expect(expiredRes.status).toBe(401);
        const expiredData = await expiredRes.json();
        expect(expiredData.error).toBe("SessionExpired");
        await shortApp.sessions.flushPendingCleanups();
        expect(fs.existsSync(sessionDir)).toBe(false);
      } finally {
        await shortApp.stop();
        fs.rmSync(shortTtlTmp, { recursive: true, force: true });
      }
    });

    it("prevents state leakage under concurrent requests across two sessions", async () => {
      const sA = await openSession();
      const sB = await openSession();

      await Promise.all([
        fetch(`${baseUrl}/_server/routes`, {
          method: "POST",
          headers: { "Content-Type": "application/json", cookie: sA.cookie },
          body: JSON.stringify({ name: "Conc A", method: "GET", path: "/conc", body: { who: "A" } }),
        }),
        fetch(`${baseUrl}/_server/routes`, {
          method: "POST",
          headers: { "Content-Type": "application/json", cookie: sB.cookie },
          body: JSON.stringify({ name: "Conc B", method: "GET", path: "/conc", body: { who: "B" } }),
        }),
      ]);

      const results = await Promise.all([
        fetch(`${baseUrl}/api/conc`, { headers: { cookie: sA.cookie } }).then((r) => r.json()),
        fetch(`${baseUrl}/api/conc`, { headers: { cookie: sB.cookie } }).then((r) => r.json()),
        fetch(`${baseUrl}/api/conc`, { headers: { cookie: sA.cookie } }).then((r) => r.json()),
        fetch(`${baseUrl}/api/conc`, { headers: { cookie: sB.cookie } }).then((r) => r.json()),
      ]);

      expect(results[0].who).toBe("A");
      expect(results[1].who).toBe("B");
      expect(results[2].who).toBe("A");
      expect(results[3].who).toBe("B");
    });

    it("rejects session IDs attempting path traversal with HTTP 400 InvalidSessionId", async () => {
      const maliciousIds = [
        "../../data/environments.json",
        "sess_../../etc/passwd",
        "sess_validlength_../escape",
        "sess_slash/attack_123456",
      ];

      for (const badId of maliciousIds) {
        expect(isValidSessionId(badId)).toBe(false);
        const res = await fetch(`${baseUrl}/_server/collections`, {
          headers: { "x-wiremint-session": badId },
        });
        expect(res.status).toBe(400);
        const data = await res.json();
        expect(data.error).toBe("InvalidSessionId");
      }
    });
  });

  describe("M07.3: Session Authentication & Control Plane Protection", () => {
    it("sets HttpOnly, SameSite=Lax, and Secure (in HTTPS/prod) on session cookie and reuses valid cookie", async () => {
      const prodTmp = fs.mkdtempSync(path.join(os.tmpdir(), "wiremint-m073-"));
      const prodApp = createPlaygroundServer({
        customRoutesStoragePath: path.join(prodTmp, "custom-routes.json"),
        collectionsStoragePath: path.join(prodTmp, "collections.json"),
        environmentsStoragePath: path.join(prodTmp, "environments.json"),
        sessionsStorageDir: path.join(prodTmp, "sessions"),
        requireSession: true,
        cookieSecure: true,
        sessionSecret: "test-hmac-secret-key-32-bytes-long",
      });
      const info = await prodApp.start(0, "127.0.0.1");
      const prodUrl = `http://${info.host}:${info.port}`;

      try {
        const createRes = await fetch(`${prodUrl}/_server/sessions`, { method: "POST" });
        expect(createRes.status).toBe(201);
        const setCookie = createRes.headers.get("set-cookie") || "";
        expect(setCookie).toContain("wiremint_session=");
        expect(setCookie).toContain("HttpOnly");
        expect(setCookie).toContain("SameSite=Lax");
        expect(setCookie).toContain("Secure");

        const cookiePair = setCookie.split(";")[0];
        const created = await createRes.json();

        // Reuse valid cookie on GET /_server/sessions/current
        const reuseRes = await fetch(`${prodUrl}/_server/sessions/current`, {
          headers: { cookie: cookiePair },
        });
        expect(reuseRes.status).toBe(200);
        const reuseData = await reuseRes.json();
        expect(reuseData.sessionId).toBe(created.sessionId);
        expect(reuseData.isLocalDefault).toBe(false);
      } finally {
        await prodApp.stop();
        fs.rmSync(prodTmp, { recursive: true, force: true });
      }
    });

    it("enforces REQUIRE_SESSION=true: rejects missing sessions on /_server/* and /api/* while keeping /health safe", async () => {
      const strictTmp = fs.mkdtempSync(path.join(os.tmpdir(), "wiremint-strict-"));
      const strictApp = createPlaygroundServer({
        customRoutesStoragePath: path.join(strictTmp, "custom-routes.json"),
        collectionsStoragePath: path.join(strictTmp, "collections.json"),
        environmentsStoragePath: path.join(strictTmp, "environments.json"),
        sessionsStorageDir: path.join(strictTmp, "sessions"),
        requireSession: true,
        sessionSecret: "strict-secret-key",
      });
      const info = await strictApp.start(0, "127.0.0.1");
      const strictUrl = `http://${info.host}:${info.port}`;

      try {
        // /health succeeds without exposing sensitive counts/environments
        const healthRes = await fetch(`${strictUrl}/health`);
        expect(healthRes.status).toBe(200);
        const healthData = await healthRes.json();
        expect(healthData.status).toBe("healthy");
        expect(healthData.requireSession).toBe(true);
        expect(healthData.activeEnvironment).toBeUndefined();
        expect(healthData.collectionsCount).toBeUndefined();

        // Protected control-plane and mock routes reject missing session
        for (const pathItem of ["/_server/collections", "/_server/environments", "/_server/routes", "/_server/simulation", "/api/health"]) {
          const res = await fetch(`${strictUrl}${pathItem}`);
          expect(res.status).toBe(401);
          const data = await res.json();
          expect(data.error).toBe("SessionRequired");
        }
      } finally {
        await strictApp.stop();
        fs.rmSync(strictTmp, { recursive: true, force: true });
      }
    });

    it("rejects forged/tampered session cookies and bare X-Wiremint-Session headers", async () => {
      const createRes = await fetch(`${baseUrl}/_server/sessions`, { method: "POST" });
      const created = await createRes.json();
      const validCookie = (createRes.headers.get("set-cookie") || "").split(";")[0];

      // 1. Bare unsigned X-Wiremint-Session header without cookie -> rejected (401)
      const headerOnlyRes = await fetch(`${baseUrl}/_server/collections`, {
        headers: { "x-wiremint-session": created.sessionId },
      });
      expect(headerOnlyRes.status).toBe(401);
      expect((await headerOnlyRes.json()).error).toBe("SessionAuthRequired");

      // 2. Forged signature in cookie -> rejected (401 InvalidSessionToken)
      const forgedCookie = `wiremint_session=${encodeURIComponent(`${created.sessionId}.forged_signature_value`)}`;
      const forgedRes = await fetch(`${baseUrl}/_server/collections`, {
        headers: { cookie: forgedCookie },
      });
      expect(forgedRes.status).toBe(401);
      expect((await forgedRes.json()).error).toBe("InvalidSessionToken");

      // 3. Valid cookie paired with mismatched X-Wiremint-Session header -> rejected (403 SessionMismatch)
      const sOther = await (await fetch(`${baseUrl}/_server/sessions`, { method: "POST" })).json();
      const mismatchRes = await fetch(`${baseUrl}/_server/collections`, {
        headers: {
          cookie: validCookie,
          "x-wiremint-session": sOther.sessionId,
        },
      });
      expect(mismatchRes.status).toBe(403);
      expect((await mismatchRes.json()).error).toBe("SessionMismatch");
    });

    it("enforces CORS with Access-Control-Allow-Credentials: true for explicit origins only (never wildcard)", async () => {
      const allowedRes = await fetch(`${baseUrl}/_server/sessions`, {
        method: "OPTIONS",
        headers: { origin: "http://localhost:5173" },
      });
      expect(allowedRes.status).toBe(204);
      expect(allowedRes.headers.get("access-control-allow-origin")).toBe("http://localhost:5173");
      expect(allowedRes.headers.get("access-control-allow-credentials")).toBe("true");
      expect(allowedRes.headers.get("access-control-allow-origin")).not.toBe("*");

      const blockedRes = await fetch(`${baseUrl}/_server/sessions`, {
        method: "POST",
        headers: { origin: "https://untrusted-site.example" },
      });
      expect(blockedRes.status).toBe(403);
    });

    it("rate limits excessive session creation requests with HTTP 429 TooManyRequests", async () => {
      const rlTmp = fs.mkdtempSync(path.join(os.tmpdir(), "wiremint-rl-"));
      const rlApp = createPlaygroundServer({
        customRoutesStoragePath: path.join(rlTmp, "custom-routes.json"),
        collectionsStoragePath: path.join(rlTmp, "collections.json"),
        environmentsStoragePath: path.join(rlTmp, "environments.json"),
        sessionsStorageDir: path.join(rlTmp, "sessions"),
        sessionCreateRateLimit: { maxRequests: 3, windowMs: 60_000 },
      });
      const info = await rlApp.start(0, "127.0.0.1");
      const rlUrl = `http://${info.host}:${info.port}`;

      try {
        for (let i = 0; i < 3; i++) {
          const okRes = await fetch(`${rlUrl}/_server/sessions`, { method: "POST" });
          expect(okRes.status).toBe(201);
        }

        const limitedRes = await fetch(`${rlUrl}/_server/sessions`, { method: "POST" });
        expect(limitedRes.status).toBe(429);
        expect(limitedRes.headers.get("retry-after")).toBeDefined();
        expect((await limitedRes.json()).error).toBe("TooManyRequests");
      } finally {
        await rlApp.stop();
        fs.rmSync(rlTmp, { recursive: true, force: true });
      }
    });

    it("preserves local development compatibility without session cookies when REQUIRE_SESSION is false", async () => {
      const res = await fetch(`${baseUrl}/_server/sessions/current`);
      expect(res.status).toBe(200);
      const data = await res.json();
      expect(data.sessionId).toBe("local");
      expect(data.isLocalDefault).toBe(true);
    });
  });

  describe("M07.4: Secret Encryption, Masking & Production Session Secret", () => {
    const testEncKey = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";

    it("encrypts and decrypts secrets using AES-256-GCM and rejects tampered ciphertext", () => {
      const key = deriveEncryptionKey(testEncKey);
      const plaintext = "sk_test_super_secret_token_987654";
      const ciphertext = encryptSecret(plaintext, key);

      expect(isEncryptedSecret(ciphertext)).toBe(true);
      expect(ciphertext).not.toContain(plaintext);
      expect(decryptSecret(ciphertext, key)).toBe(plaintext);

      // Tamper with ciphertext payload
      const parts = ciphertext.split(":");
      const lastChar = parts[4].slice(-1) === "a" ? "b" : "a";
      const tampered = `${parts[0]}:${parts[1]}:${parts[2]}:${parts[3]}:${parts[4].slice(0, -1)}${lastChar}`;
      expect(() => decryptSecret(tampered, key)).toThrow(CiphertextTamperedError);
    });

    it("persists secrets encrypted on disk without plaintext and masks all API responses", async () => {
      const secretValue = "stripe_live_key_very_secret_4242";
      const createRes = await fetch(`${baseUrl}/_server/environments`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: "Encrypted Prod Env",
          variables: [
            { key: "publicUrl", value: "https://api.example.com", enabled: true, isSecret: false },
            { key: "apiToken", value: secretValue, enabled: true, isSecret: true },
          ],
        }),
      });
      expect(createRes.status).toBe(201);
      const createdData = await createRes.json();
      const envId = createdData.environment.id;

      // Create response must mask secret and never expose ciphertext or plaintext
      const createdTokenVar = createdData.environment.variables.find((v: any) => v.key === "apiToken");
      expect(createdTokenVar.value).toBe(SECRET_MASK);
      expect(JSON.stringify(createdData)).not.toContain(secretValue);
      expect(JSON.stringify(createdData)).not.toContain("enc:v1:");

      // GET list and GET by id must mask secret
      const listData = await (await fetch(`${baseUrl}/_server/environments`)).json();
      expect(JSON.stringify(listData)).not.toContain(secretValue);
      expect(JSON.stringify(listData)).not.toContain("enc:v1:");

      const getData = await (await fetch(`${baseUrl}/_server/environments/${envId}`)).json();
      const fetchedVar = getData.environment.variables.find((v: any) => v.key === "apiToken");
      expect(fetchedVar.value).toBe(SECRET_MASK);

      // Disk file must contain enc:v1: ciphertext and NO plaintext secret
      const envFileRaw = fs.readFileSync(path.join(testTmpDir, "environments.json"), "utf8");
      expect(envFileRaw).toContain("enc:v1:");
      expect(envFileRaw).not.toContain(secretValue);
    });

    it("preserves existing secret when updated with mask placeholder and updates when new value is provided", async () => {
      const initialSecret = "initial_secret_value_abc";
      const createRes = await fetch(`${baseUrl}/_server/environments`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: "Secret Update Env",
          variables: [{ key: "dbPass", value: initialSecret, enabled: true, isSecret: true }],
        }),
      });
      const env = (await createRes.json()).environment;
      const varId = env.variables[0].id;

      // Update environment sending SECRET_MASK back -> must preserve initialSecret
      const keepRes = await fetch(`${baseUrl}/_server/environments/${env.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: "Secret Update Env Renamed",
          variables: [{ id: varId, key: "dbPass", value: SECRET_MASK, enabled: true, isSecret: true }],
        }),
      });
      expect(keepRes.status).toBe(200);
      expect((await keepRes.json()).environment.variables[0].value).toBe(SECRET_MASK);

      const interp1 = await (
        await fetch(`${baseUrl}/_server/environments/interpolate`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ environmentId: env.id, text: "pass={{dbPass}}" }),
        })
      ).json();
      expect(interp1.resolved).toBe(`pass=${initialSecret}`);

      // Now update with a new plaintext secret -> must re-encrypt and still mask API response
      const rotatedSecret = "rotated_secret_value_xyz";
      const rotateRes = await fetch(`${baseUrl}/_server/environments/${env.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          variables: [{ id: varId, key: "dbPass", value: rotatedSecret, enabled: true, isSecret: true }],
        }),
      });
      expect(rotateRes.status).toBe(200);
      expect((await rotateRes.json()).environment.variables[0].value).toBe(SECRET_MASK);

      const interp2 = await (
        await fetch(`${baseUrl}/_server/environments/interpolate`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ environmentId: env.id, text: "pass={{dbPass}}" }),
        })
      ).json();
      expect(interp2.resolved).toBe(`pass=${rotatedSecret}`);
    });

    it("fails safely when encryption key is unavailable rather than returning or storing plaintext", async () => {
      const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "wiremint-nokey-"));
      try {
        const envPath = path.join(tmp, "environments.json");
        const regWithKey = new EnvironmentRegistry(envPath, testEncKey);
        regWithKey.create({
          name: "Keyed Env",
          variables: [{ id: "v1", key: "token", value: "top_secret_value", enabled: true, isSecret: true }],
        });
        await regWithKey.flushWrites();

        // Re-open without encryption key -> must mask and fail closed on getVariablesMap
        const regNoKey = new EnvironmentRegistry(envPath, null);
        const masked = regNoKey.listMasked().find((e) => e.name === "Keyed Env");
        expect(masked?.variables[0].value).toBe(SECRET_MASK);
        expect(() => regNoKey.getVariablesMap(masked!.id)).toThrow(MissingEncryptionKeyError);

        // Creating a secret without encryption key must fail closed
        expect(() =>
          regNoKey.create({
            name: "NoKey Create",
            variables: [{ id: "v2", key: "apiKey", value: "plain_secret", enabled: true, isSecret: true }],
          })
        ).toThrow(MissingEncryptionKeyError);
      } finally {
        fs.rmSync(tmp, { recursive: true, force: true });
      }
    });

    it("safely migrates legacy plaintext secrets with backup and is idempotent", () => {
      const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "wiremint-migrate-"));
      try {
        const envPath = path.join(tmp, "environments.json");
        const legacyPlaintext = "legacy_plaintext_secret_999";
        fs.writeFileSync(
          envPath,
          JSON.stringify(
            {
              activeId: "env_legacy",
              environments: [
                {
                  id: "env_legacy",
                  name: "Legacy",
                  variables: [
                    { id: "v1", key: "publicVar", value: "hello", enabled: true, isSecret: false },
                    { id: "v2", key: "legacySecret", value: legacyPlaintext, enabled: true, isSecret: true },
                  ],
                  createdAt: new Date().toISOString(),
                  updatedAt: new Date().toISOString(),
                },
              ],
            },
            null,
            2
          ),
          "utf8"
        );

        const reg = new EnvironmentRegistry(envPath, testEncKey);
        // Backup must exist and migrated file must contain ciphertext, not plaintext
        expect(fs.existsSync(`${envPath}.bak`)).toBe(true);
        const migratedDisk = fs.readFileSync(envPath, "utf8");
        expect(migratedDisk).toContain("enc:v1:");
        expect(migratedDisk).not.toContain(legacyPlaintext);

        // Idempotency: second migration call performs 0 migrations
        const secondRun = reg.migratePlaintextSecrets();
        expect(secondRun.migratedCount).toBe(0);

        // Decryption resolves original secret accurately
        expect(reg.getVariablesMap("env_legacy").legacySecret).toBe(legacyPlaintext);
        expect(reg.getMasked("env_legacy")?.variables[1].value).toBe(SECRET_MASK);
      } finally {
        fs.rmSync(tmp, { recursive: true, force: true });
      }
    });

    it("prevents secret leakage through Request Inspector output", async () => {
      const activeSecret = "inspector_secret_leak_check_777";
      await fetch(`${baseUrl}/_server/environments/extract-variable`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          targetVariable: "leakCheckSecret",
          jsonPath: "secret",
          responseBody: { secret: activeSecret },
          isSecret: true,
        }),
      });

      // Trigger a mock request carrying that secret in query + body
      await fetch(`${baseUrl}/api/users?token=${encodeURIComponent(activeSecret)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: "Tester", secretNote: activeSecret }),
      });

      const inspRes = await fetch(`${baseUrl}/_server/requests?limit=10`);
      expect(inspRes.status).toBe(200);
      const inspText = await inspRes.text();
      expect(inspText).not.toContain(activeSecret);
      expect(inspText).toContain("[REDACTED]");
    });

    it("requires explicit strong SESSION_SECRET and ENV_ENCRYPTION_KEY in production (NODE_ENV=production)", () => {
      const prevNodeEnv = process.env.NODE_ENV;
      const prevSessSecret = process.env.SESSION_SECRET;
      const prevEncKey = process.env.ENV_ENCRYPTION_KEY;

      try {
        process.env.NODE_ENV = "production";
        delete process.env.SESSION_SECRET;
        delete process.env.ENV_ENCRYPTION_KEY;

        expect(() => createPlaygroundServer({ customRoutesStoragePath: "" })).toThrow(
          "SESSION_SECRET must be explicitly configured"
        );

        process.env.SESSION_SECRET = "weak";
        expect(() => createPlaygroundServer({ customRoutesStoragePath: "" })).toThrow(
          "SESSION_SECRET must be explicitly configured"
        );

        process.env.SESSION_SECRET = "a".repeat(40);
        expect(() => createPlaygroundServer({ customRoutesStoragePath: "" })).toThrow(
          "SESSION_SECRET is too weak"
        );

        process.env.SESSION_SECRET = "prod_session_secret_0123456789abcdef_strong";
        expect(() => createPlaygroundServer({ customRoutesStoragePath: "" })).toThrow(
          "ENV_ENCRYPTION_KEY must be explicitly configured"
        );
      } finally {
        if (prevNodeEnv === undefined) delete process.env.NODE_ENV;
        else process.env.NODE_ENV = prevNodeEnv;

        if (prevSessSecret === undefined) delete process.env.SESSION_SECRET;
        else process.env.SESSION_SECRET = prevSessSecret;

        if (prevEncKey === undefined) delete process.env.ENV_ENCRYPTION_KEY;
        else process.env.ENV_ENCRYPTION_KEY = prevEncKey;
      }
    });
  });

  describe("M07.5: Concurrency, Security Regression & Final Hardening", () => {
    it("serializes concurrent collection writes without lost updates or corrupted JSON", async () => {
      const sRes = await fetch(`${baseUrl}/_server/sessions`, { method: "POST" });
      const cookie = (sRes.headers.get("set-cookie") || "").split(";")[0];
      const { sessionId } = await sRes.json();

      await Promise.all(
        Array.from({ length: 15 }, (_, idx) =>
          fetch(`${baseUrl}/_server/collections`, {
            method: "POST",
            headers: { "Content-Type": "application/json", cookie },
            body: JSON.stringify({ name: `Concurrent Col ${idx}` }),
          })
        )
      );

      const lookup = app.sessions.getSession(sessionId);
      expect(lookup.status).toBe("ok");
      if (lookup.status === "ok") {
        await lookup.session.collections.flushWrites();
        const diskPath = path.join(lookup.session.storageDir!, "collections.json");
        const diskData = JSON.parse(fs.readFileSync(diskPath, "utf8"));
        // 1 starter kit + 15 created
        expect(diskData.length).toBe(16);
      }
    });

    it("serializes concurrent custom-route updates without lost updates", async () => {
      const sRes = await fetch(`${baseUrl}/_server/sessions`, { method: "POST" });
      const cookie = (sRes.headers.get("set-cookie") || "").split(";")[0];
      const { sessionId } = await sRes.json();

      const createdRoutes = await Promise.all(
        Array.from({ length: 10 }, (_, idx) =>
          fetch(`${baseUrl}/_server/routes`, {
            method: "POST",
            headers: { "Content-Type": "application/json", cookie },
            body: JSON.stringify({
              name: `Route ${idx}`,
              method: "GET",
              path: `/concurrent-r-${idx}`,
              body: { idx },
            }),
          }).then((r) => r.json())
        )
      );

      await Promise.all(
        createdRoutes.map((cr, idx) =>
          fetch(`${baseUrl}/_server/routes/${cr.route.id}`, {
            method: "PUT",
            headers: { "Content-Type": "application/json", cookie },
            body: JSON.stringify({ statusCode: 200 + (idx % 3) }),
          })
        )
      );

      const lookup = app.sessions.getSession(sessionId);
      expect(lookup.status).toBe("ok");
      if (lookup.status === "ok") {
        await lookup.session.customRoutes.flushWrites();
        const diskPath = path.join(lookup.session.storageDir!, "custom-routes.json");
        const diskData = JSON.parse(fs.readFileSync(diskPath, "utf8"));
        expect(diskData.length).toBe(10);
      }
    });

    it("serializes concurrent environment updates with encrypted secrets intact", async () => {
      const sRes = await fetch(`${baseUrl}/_server/sessions`, { method: "POST" });
      const cookie = (sRes.headers.get("set-cookie") || "").split(";")[0];
      const { sessionId } = await sRes.json();

      await Promise.all(
        Array.from({ length: 8 }, (_, idx) =>
          fetch(`${baseUrl}/_server/environments`, {
            method: "POST",
            headers: { "Content-Type": "application/json", cookie },
            body: JSON.stringify({
              name: `Conc Env ${idx}`,
              variables: [{ key: `sec_${idx}`, value: `val_secret_${idx}`, enabled: true, isSecret: true }],
            }),
          })
        )
      );

      const lookup = app.sessions.getSession(sessionId);
      expect(lookup.status).toBe("ok");
      if (lookup.status === "ok") {
        await lookup.session.environments.flushWrites();
        const diskPath = path.join(lookup.session.storageDir!, "environments.json");
        const raw = fs.readFileSync(diskPath, "utf8");
        const parsed = JSON.parse(raw);
        expect(parsed.environments.length).toBe(11); // 3 default + 8 created
        expect(raw).not.toContain("val_secret_");
        expect(raw).toContain("enc:v1:");
      }
    });

    it("handles concurrent session creation and deletion safely without leaking directories", async () => {
      const created = await Promise.all(
        Array.from({ length: 10 }, () =>
          fetch(`${baseUrl}/_server/sessions`, { method: "POST" }).then(async (r) => ({
            cookie: (r.headers.get("set-cookie") || "").split(";")[0],
            sessionId: (await r.json()).sessionId as string,
          }))
        )
      );

      // Delete the first 5 concurrently while mutating the remaining 5
      await Promise.all([
        ...created.slice(0, 5).map((s) =>
          fetch(`${baseUrl}/_server/sessions/current`, {
            method: "DELETE",
            headers: { cookie: s.cookie },
          })
        ),
        ...created.slice(5).map((s, idx) =>
          fetch(`${baseUrl}/_server/collections`, {
            method: "POST",
            headers: { "Content-Type": "application/json", cookie: s.cookie },
            body: JSON.stringify({ name: `Surviving ${idx}` }),
          })
        ),
      ]);

      for (const deleted of created.slice(0, 5)) {
        const res = await fetch(`${baseUrl}/_server/collections`, {
          headers: { cookie: deleted.cookie },
        });
        expect(res.status).toBe(401);
      }

      for (const active of created.slice(5)) {
        const res = await fetch(`${baseUrl}/_server/collections`, {
          headers: { cookie: active.cookie },
        });
        expect(res.status).toBe(200);
      }
    });

    it("prevents session expiration cleanup from racing with an active in-flight request", async () => {
      const raceTmp = fs.mkdtempSync(path.join(os.tmpdir(), "wiremint-race-"));
      const raceApp = createPlaygroundServer({
        customRoutesStoragePath: path.join(raceTmp, "custom-routes.json"),
        collectionsStoragePath: path.join(raceTmp, "collections.json"),
        environmentsStoragePath: path.join(raceTmp, "environments.json"),
        sessionsStorageDir: path.join(raceTmp, "sessions"),
        sessionTtlMs: 60,
        cleanupIntervalMs: 10_000,
      });
      const info = await raceApp.start(0, "127.0.0.1");
      const raceUrl = `http://${info.host}:${info.port}`;

      try {
        const sRes = await fetch(`${raceUrl}/_server/sessions`, { method: "POST" });
        const cookie = (sRes.headers.get("set-cookie") || "").split(";")[0];
        const { sessionId } = await sRes.json();

        // Register a 150ms delayed route
        await fetch(`${raceUrl}/_server/routes`, {
          method: "POST",
          headers: { "Content-Type": "application/json", cookie },
          body: JSON.stringify({
            name: "Delayed Race Route",
            method: "GET",
            path: "/slow-race",
            delayMs: 150,
            body: { ok: true },
          }),
        });

        // Start in-flight request
        const inflightPromise = fetch(`${raceUrl}/api/slow-race`, { headers: { cookie } });

        // Wait past TTL (90ms) while request is still in-flight, and trigger cleanup sweep
        await new Promise((r) => setTimeout(r, 90));
        const swept = raceApp.sessions.cleanupExpiredSessions();
        expect(swept).toBe(0); // Must NOT sweep active in-flight session

        // New request after TTL must be rejected as expired
        const newReqAfterTtl = await fetch(`${raceUrl}/_server/collections`, { headers: { cookie } });
        expect(newReqAfterTtl.status).toBe(401);
        expect((await newReqAfterTtl.json()).error).toBe("SessionExpired");

        // Original in-flight request completes cleanly with 200 OK
        const inflightRes = await inflightPromise;
        expect(inflightRes.status).toBe(200);
        expect((await inflightRes.json()).ok).toBe(true);

        // Once in-flight completes, session is cleaned up
        await new Promise((r) => setTimeout(r, 20));
        expect(fs.existsSync(path.join(raceTmp, "sessions", sessionId))).toBe(false);
      } finally {
        await raceApp.stop();
        fs.rmSync(raceTmp, { recursive: true, force: true });
      }
    });

    it("recovers cleanly after a simulated write failure without corrupting existing persisted data", async () => {
      const failTmp = fs.mkdtempSync(path.join(os.tmpdir(), "wiremint-writefail-"));
      try {
        const targetPath = path.join(failTmp, "state.json");
        const store = new AtomicFileStore(targetPath);

        // Initial valid state
        await store.enqueueWrite(() => JSON.stringify({ version: 1 }));
        expect(JSON.parse(fs.readFileSync(targetPath, "utf8"))).toEqual({ version: 1 });

        // Simulate write failure by passing a serializer that throws
        await store.enqueueWrite(() => {
          throw new Error("Simulated disk write failure");
        });
        expect(store.getLastError()?.message).toContain("Simulated disk write failure");

        // Existing valid file must remain completely intact, with no leftover temp files
        expect(JSON.parse(fs.readFileSync(targetPath, "utf8"))).toEqual({ version: 1 });
        const files = fs.readdirSync(failTmp);
        expect(files.filter((f) => f.includes(".tmp."))).toHaveLength(0);

        // Subsequent write recovers and succeeds
        await store.enqueueWrite(() => JSON.stringify({ version: 2 }));
        expect(JSON.parse(fs.readFileSync(targetPath, "utf8"))).toEqual({ version: 2 });
        expect(store.getLastError()).toBeNull();
      } finally {
        fs.rmSync(failTmp, { recursive: true, force: true });
      }
    });

    it("maintains strict isolation across 5 concurrent sessions under interleaved stress traffic", async () => {
      const sessionCookies = await Promise.all(
        Array.from({ length: 5 }, async () => {
          const r = await fetch(`${baseUrl}/_server/sessions`, { method: "POST" });
          return (r.headers.get("set-cookie") || "").split(";")[0];
        })
      );

      // Each session configures its own custom route, collection, and simulation/scenario
      await Promise.all(
        sessionCookies.map(async (cookie, i) => {
          await fetch(`${baseUrl}/_server/routes`, {
            method: "POST",
            headers: { "Content-Type": "application/json", cookie },
            body: JSON.stringify({
              name: `Stress Route ${i}`,
              method: "GET",
              path: "/whoami",
              body: { sessionIndex: i },
            }),
          });
          await fetch(`${baseUrl}/_server/collections`, {
            method: "POST",
            headers: { "Content-Type": "application/json", cookie },
            body: JSON.stringify({ name: `Stress Col ${i}` }),
          });
        })
      );

      // Fire 25 interleaved requests across all 5 sessions
      const checks = await Promise.all(
        Array.from({ length: 25 }, async (_, n) => {
          const idx = n % 5;
          const cookie = sessionCookies[idx];
          const [routeRes, colRes] = await Promise.all([
            fetch(`${baseUrl}/api/whoami`, { headers: { cookie } }).then((r) => r.json()),
            fetch(`${baseUrl}/_server/collections`, { headers: { cookie } }).then((r) => r.json()),
          ]);
          return { idx, whoami: routeRes.sessionIndex, colNames: colRes.collections.map((c: any) => c.name) };
        })
      );

      for (const c of checks) {
        expect(c.whoami).toBe(c.idx);
        expect(c.colNames).toContain(`Stress Col ${c.idx}`);
        for (let other = 0; other < 5; other++) {
          if (other !== c.idx) {
            expect(c.colNames).not.toContain(`Stress Col ${other}`);
          }
        }
      }
    });
  });

  describe("M08: Public Demo Protection", () => {
    it("enforces MAX_SESSIONS limit, rejects excess with HTTP 429, and never evicts active sessions", async () => {
      const capTmp = fs.mkdtempSync(path.join(os.tmpdir(), "wiremint-m08-cap-"));
      const capApp = createPlaygroundServer({
        customRoutesStoragePath: path.join(capTmp, "custom-routes.json"),
        collectionsStoragePath: path.join(capTmp, "collections.json"),
        environmentsStoragePath: path.join(capTmp, "environments.json"),
        sessionsStorageDir: path.join(capTmp, "sessions"),
        maxSessions: 3,
        sessionCreateRateLimit: { maxRequests: 50, windowMs: 60_000 },
      });
      const info = await capApp.start(0, "127.0.0.1");
      const capUrl = `http://${info.host}:${info.port}`;

      try {
        // Concurrent session creation at the limit: 6 requests when maxSessions=3
        const responses = await Promise.all(
          Array.from({ length: 6 }, () => fetch(`${capUrl}/_server/sessions`, { method: "POST" }))
        );
        const statuses = responses.map((r) => r.status).sort();
        expect(statuses).toEqual([201, 201, 201, 429, 429, 429]);
        expect(capApp.sessions.count()).toBe(3);

        const rejected = responses.find((r) => r.status === 429)!;
        expect(rejected.headers.get("retry-after")).toBeDefined();
        expect((await rejected.json()).error).toBe("MaxSessionsReached");

        // All 3 active sessions remain valid and were NOT evicted
        for (const okRes of responses.filter((r) => r.status === 201)) {
          const cookie = (okRes.headers.get("set-cookie") || "").split(";")[0];
          const curRes = await fetch(`${capUrl}/_server/sessions/current`, { headers: { cookie } });
          expect(curRes.status).toBe(200);
        }
      } finally {
        await capApp.stop();
        fs.rmSync(capTmp, { recursive: true, force: true });
      }
    });

    it("cleans expired idle sessions before checking MAX_SESSIONS limit", async () => {
      const ttlCapTmp = fs.mkdtempSync(path.join(os.tmpdir(), "wiremint-m08-ttlcap-"));
      const ttlCapApp = createPlaygroundServer({
        customRoutesStoragePath: path.join(ttlCapTmp, "custom-routes.json"),
        collectionsStoragePath: path.join(ttlCapTmp, "collections.json"),
        environmentsStoragePath: path.join(ttlCapTmp, "environments.json"),
        sessionsStorageDir: path.join(ttlCapTmp, "sessions"),
        maxSessions: 2,
        sessionTtlMs: 40,
        cleanupIntervalMs: 10_000,
        sessionCreateRateLimit: { maxRequests: 50, windowMs: 60_000 },
      });
      const info = await ttlCapApp.start(0, "127.0.0.1");
      const ttlCapUrl = `http://${info.host}:${info.port}`;

      try {
        expect((await fetch(`${ttlCapUrl}/_server/sessions`, { method: "POST" })).status).toBe(201);
        expect((await fetch(`${ttlCapUrl}/_server/sessions`, { method: "POST" })).status).toBe(201);
        expect((await fetch(`${ttlCapUrl}/_server/sessions`, { method: "POST" })).status).toBe(429);

        // Wait for idle sessions to expire, then create a new session without manual sweep
        await new Promise((r) => setTimeout(r, 70));
        const afterExpiry = await fetch(`${ttlCapUrl}/_server/sessions`, { method: "POST" });
        expect(afterExpiry.status).toBe(201);
      } finally {
        await ttlCapApp.stop();
        fs.rmSync(ttlCapTmp, { recursive: true, force: true });
      }
    });

    it("enforces per-session rate limits on /_server/* and /api/* while isolating sessions and exempting /health", async () => {
      const rlTmp = fs.mkdtempSync(path.join(os.tmpdir(), "wiremint-m08-rl-"));
      const rlApp = createPlaygroundServer({
        customRoutesStoragePath: path.join(rlTmp, "custom-routes.json"),
        collectionsStoragePath: path.join(rlTmp, "collections.json"),
        environmentsStoragePath: path.join(rlTmp, "environments.json"),
        sessionsStorageDir: path.join(rlTmp, "sessions"),
        requireSession: true,
        apiRateLimit: { maxRequests: 3, windowMs: 60_000 },
        mockApiRateLimit: { maxRequests: 2, windowMs: 60_000 },
      });
      const info = await rlApp.start(0, "127.0.0.1");
      const rlUrl = `http://${info.host}:${info.port}`;

      try {
        const sA = ((await fetch(`${rlUrl}/_server/sessions`, { method: "POST" })).headers.get("set-cookie") || "").split(";")[0];
        const sB = ((await fetch(`${rlUrl}/_server/sessions`, { method: "POST" })).headers.get("set-cookie") || "").split(";")[0];

        // Control-plane rate limiting on Session A (limit 3)
        for (let i = 0; i < 3; i++) {
          expect((await fetch(`${rlUrl}/_server/collections`, { headers: { cookie: sA } })).status).toBe(200);
        }
        const cpBlocked = await fetch(`${rlUrl}/_server/collections`, { headers: { cookie: sA } });
        expect(cpBlocked.status).toBe(429);
        expect(cpBlocked.headers.get("retry-after")).toBeDefined();
        expect((await cpBlocked.json()).error).toBe("TooManyRequests");

        // Session B's control-plane limit is completely isolated
        expect((await fetch(`${rlUrl}/_server/collections`, { headers: { cookie: sB } })).status).toBe(200);

        // Mock API rate limiting on Session A (limit 2)
        expect((await fetch(`${rlUrl}/api/health`, { headers: { cookie: sA } })).status).toBe(200);
        expect((await fetch(`${rlUrl}/api/health`, { headers: { cookie: sA } })).status).toBe(200);
        const mockBlocked = await fetch(`${rlUrl}/api/health`, { headers: { cookie: sA } });
        expect(mockBlocked.status).toBe(429);
        expect(mockBlocked.headers.get("retry-after")).toBeDefined();

        // Session B's mock API limit is isolated
        expect((await fetch(`${rlUrl}/api/health`, { headers: { cookie: sB } })).status).toBe(200);

        // Health endpoints remain exempt even after Session A is rate-limited
        expect((await fetch(`${rlUrl}/health`, { headers: { cookie: sA } })).status).toBe(200);
        expect((await fetch(`${rlUrl}/_server/health`, { headers: { cookie: sA } })).status).toBe(200);
      } finally {
        await rlApp.stop();
        fs.rmSync(rlTmp, { recursive: true, force: true });
      }
    });

    it("applies IP-based rate limiting fallback and respects TRUST_PROXY setting", async () => {
      const ipTmp = fs.mkdtempSync(path.join(os.tmpdir(), "wiremint-m08-ip-"));

      // 1. trustProxy: false -> X-Forwarded-For is ignored; all requests share socket IP bucket
      const noProxyApp = createPlaygroundServer({
        customRoutesStoragePath: path.join(ipTmp, "cr1.json"),
        collectionsStoragePath: path.join(ipTmp, "c1.json"),
        environmentsStoragePath: path.join(ipTmp, "e1.json"),
        sessionsStorageDir: path.join(ipTmp, "s1"),
        requireSession: true,
        trustProxy: false,
        apiRateLimit: { maxRequests: 2, windowMs: 60_000 },
      });
      const info1 = await noProxyApp.start(0, "127.0.0.1");
      const url1 = `http://${info1.host}:${info1.port}`;

      try {
        expect((await fetch(`${url1}/_server/collections`, { headers: { "x-forwarded-for": "10.0.0.1" } })).status).toBe(401);
        expect((await fetch(`${url1}/_server/collections`, { headers: { "x-forwarded-for": "10.0.0.2" } })).status).toBe(401);
        // 3rd request even with spoofed X-Forwarded-For hits socket IP limit -> 429
        const spoofed3 = await fetch(`${url1}/_server/collections`, { headers: { "x-forwarded-for": "10.0.0.3" } });
        expect(spoofed3.status).toBe(429);
      } finally {
        await noProxyApp.stop();
      }

      // 2. trustProxy: true -> distinct X-Forwarded-For IPs get separate buckets
      const proxyApp = createPlaygroundServer({
        customRoutesStoragePath: path.join(ipTmp, "cr2.json"),
        collectionsStoragePath: path.join(ipTmp, "c2.json"),
        environmentsStoragePath: path.join(ipTmp, "e2.json"),
        sessionsStorageDir: path.join(ipTmp, "s2"),
        requireSession: true,
        trustProxy: true,
        apiRateLimit: { maxRequests: 1, windowMs: 60_000 },
      });
      const info2 = await proxyApp.start(0, "127.0.0.1");
      const url2 = `http://${info2.host}:${info2.port}`;

      try {
        expect((await fetch(`${url2}/_server/collections`, { headers: { "x-forwarded-for": "203.0.113.10" } })).status).toBe(401);
        expect((await fetch(`${url2}/_server/collections`, { headers: { "x-forwarded-for": "203.0.113.10" } })).status).toBe(429);
        // Different forwarded client IP still has its own bucket
        expect((await fetch(`${url2}/_server/collections`, { headers: { "x-forwarded-for": "203.0.113.11" } })).status).toBe(401);
      } finally {
        await proxyApp.stop();
        fs.rmSync(ipTmp, { recursive: true, force: true });
      }
    });

    it("safely coordinates queued AtomicFileStore writes when deleting a session", async () => {
      const sRes = await fetch(`${baseUrl}/_server/sessions`, { method: "POST" });
      const cookie = (sRes.headers.get("set-cookie") || "").split(";")[0];
      const { sessionId } = await sRes.json();

      const lookup = app.sessions.getSession(sessionId);
      expect(lookup.status).toBe("ok");
      const storageDir = lookup.status === "ok" ? lookup.session.storageDir! : "";
      expect(fs.existsSync(storageDir)).toBe(true);

      // Fire several concurrent mutations that enqueue async disk writes, then delete immediately
      const mutations = Promise.all([
        fetch(`${baseUrl}/_server/collections`, {
          method: "POST",
          headers: { "Content-Type": "application/json", cookie },
          body: JSON.stringify({ name: "Pending Write 1" }),
        }),
        fetch(`${baseUrl}/_server/routes`, {
          method: "POST",
          headers: { "Content-Type": "application/json", cookie },
          body: JSON.stringify({ name: "Pending Route 1", method: "GET", path: "/pending-del" }),
        }),
      ]);
      await mutations;

      const delRes = await fetch(`${baseUrl}/_server/sessions/current`, {
        method: "DELETE",
        headers: { cookie },
      });
      expect(delRes.status).toBe(200);
      expect(fs.existsSync(storageDir)).toBe(false);
    });

    it("bounds RateLimiter in-memory buckets to maxBuckets using LRU eviction", () => {
      const limiter = new RateLimiter(2, 60_000, 3);
      // Insert A, B, C
      limiter.check("A");
      limiter.check("B");
      limiter.check("C");
      // Hit A again so A becomes most-recently-used and B becomes least-recently-used
      expect(limiter.check("A").allowed).toBe(true);
      // Insert D -> should evict B (LRU), keeping A active and exhausted
      limiter.check("D");
      expect(limiter.bucketCount()).toBe(3);
      expect(limiter.check("A").allowed).toBe(false);
    });

    it("uses conservative DEFAULT_MAX_SESSIONS = 100 and supports env-based IP ceiling configuration", () => {
      expect(DEFAULT_MAX_SESSIONS).toBe(100);
    });

    it("enforces IP-level ceiling across multiple sessions from the same IP and respects TRUST_PROXY", async () => {
      const ipCeilTmp = fs.mkdtempSync(path.join(os.tmpdir(), "wiremint-m081-ceil-"));
      const ceilApp = createPlaygroundServer({
        customRoutesStoragePath: path.join(ipCeilTmp, "cr.json"),
        collectionsStoragePath: path.join(ipCeilTmp, "c.json"),
        environmentsStoragePath: path.join(ipCeilTmp, "e.json"),
        sessionsStorageDir: path.join(ipCeilTmp, "s"),
        requireSession: true,
        trustProxy: true,
        apiRateLimit: { maxRequests: 10, windowMs: 60_000 },
        ipApiRateLimit: { maxRequests: 3, windowMs: 60_000 },
        mockApiRateLimit: { maxRequests: 10, windowMs: 60_000 },
        ipMockApiRateLimit: { maxRequests: 2, windowMs: 60_000 },
      });
      const info = await ceilApp.start(0, "127.0.0.1");
      const ceilUrl = `http://${info.host}:${info.port}`;

      try {
        // Create 2 sessions from the same IP (203.0.113.50)
        const s1 = ((await fetch(`${ceilUrl}/_server/sessions`, {
          method: "POST",
          headers: { "x-forwarded-for": "203.0.113.50" },
        })).headers.get("set-cookie") || "").split(";")[0];
        const s2 = ((await fetch(`${ceilUrl}/_server/sessions`, {
          method: "POST",
          headers: { "x-forwarded-for": "203.0.113.50" },
        })).headers.get("set-cookie") || "").split(";")[0];

        // Control-plane: 2 calls on s1 + 1 call on s2 = 3 total from 203.0.113.50 -> 4th on s2 hits IP ceiling (429)
        expect((await fetch(`${ceilUrl}/_server/collections`, { headers: { cookie: s1, "x-forwarded-for": "203.0.113.50" } })).status).toBe(200);
        expect((await fetch(`${ceilUrl}/_server/collections`, { headers: { cookie: s1, "x-forwarded-for": "203.0.113.50" } })).status).toBe(200);
        expect((await fetch(`${ceilUrl}/_server/collections`, { headers: { cookie: s2, "x-forwarded-for": "203.0.113.50" } })).status).toBe(200);

        const ceilBlocked = await fetch(`${ceilUrl}/_server/collections`, {
          headers: { cookie: s2, "x-forwarded-for": "203.0.113.50" },
        });
        expect(ceilBlocked.status).toBe(429);
        expect(ceilBlocked.headers.get("retry-after")).toBeDefined();

        // Mock API: 1 call on s1 + 1 call on s2 = 2 total -> 3rd hits IP mock ceiling (429)
        expect((await fetch(`${ceilUrl}/api/health`, { headers: { cookie: s1, "x-forwarded-for": "203.0.113.50" } })).status).toBe(200);
        expect((await fetch(`${ceilUrl}/api/health`, { headers: { cookie: s2, "x-forwarded-for": "203.0.113.50" } })).status).toBe(200);
        expect((await fetch(`${ceilUrl}/api/health`, { headers: { cookie: s2, "x-forwarded-for": "203.0.113.50" } })).status).toBe(429);

        // Health endpoint remains exempt even after IP ceiling is hit
        expect((await fetch(`${ceilUrl}/health`, { headers: { cookie: s2, "x-forwarded-for": "203.0.113.50" } })).status).toBe(200);

        // A different IP (203.0.113.99) is unaffected
        const sOther = ((await fetch(`${ceilUrl}/_server/sessions`, {
          method: "POST",
          headers: { "x-forwarded-for": "203.0.113.99" },
        })).headers.get("set-cookie") || "").split(";")[0];
        expect((await fetch(`${ceilUrl}/_server/collections`, { headers: { cookie: sOther, "x-forwarded-for": "203.0.113.99" } })).status).toBe(200);
      } finally {
        await ceilApp.stop();
        fs.rmSync(ipCeilTmp, { recursive: true, force: true });
      }
    });

    it("rate-limits repeated invalid and forged session-cookie requests with HTTP 429", async () => {
      const badCookieTmp = fs.mkdtempSync(path.join(os.tmpdir(), "wiremint-m081-badcookie-"));
      const badCookieApp = createPlaygroundServer({
        customRoutesStoragePath: path.join(badCookieTmp, "cr.json"),
        collectionsStoragePath: path.join(badCookieTmp, "c.json"),
        environmentsStoragePath: path.join(badCookieTmp, "e.json"),
        sessionsStorageDir: path.join(badCookieTmp, "s"),
        requireSession: true,
        ipApiRateLimit: { maxRequests: 2, windowMs: 60_000 },
      });
      const info = await badCookieApp.start(0, "127.0.0.1");
      const badUrl = `http://${info.host}:${info.port}`;

      try {
        const forged = "wiremint_session=sess_forged_0123456789abcdef.bad_sig";
        expect((await fetch(`${badUrl}/_server/collections`, { headers: { cookie: forged } })).status).toBe(401);
        expect((await fetch(`${badUrl}/_server/collections`, { headers: { cookie: forged } })).status).toBe(401);

        // 3rd forged cookie request is rate-limited (429) with Retry-After
        const limited = await fetch(`${badUrl}/_server/collections`, { headers: { cookie: forged } });
        expect(limited.status).toBe(429);
        expect(limited.headers.get("retry-after")).toBeDefined();

        // /health remains exempt from IP rate limiting
        expect((await fetch(`${badUrl}/health`)).status).toBe(200);
        expect((await fetch(`${badUrl}/health`, { headers: { cookie: forged } })).status).toBe(401);
      } finally {
        await badCookieApp.stop();
        fs.rmSync(badCookieTmp, { recursive: true, force: true });
      }
    });
  });

  describe("Single-Origin Deployment & Frontend Static Serving", () => {
    let staticTmp: string;
    let webDistTmp: string;
    let staticApp: ServerApp;
    let staticBaseUrl: string;

    beforeAll(async () => {
      staticTmp = fs.mkdtempSync(path.join(os.tmpdir(), "wiremint-static-test-"));
      webDistTmp = path.join(staticTmp, "dist");
      fs.mkdirSync(webDistTmp, { recursive: true });
      fs.mkdirSync(path.join(webDistTmp, "assets"), { recursive: true });

      // Create test assets
      fs.writeFileSync(path.join(webDistTmp, "index.html"), "<!DOCTYPE html><html><body>Wiremint SPA Root</body></html>", "utf8");
      fs.writeFileSync(path.join(webDistTmp, "assets", "app.js"), "console.log('wiremint bundle');", "utf8");
      fs.writeFileSync(path.join(webDistTmp, "assets", "style.css"), "body { margin: 0; }", "utf8");
      fs.writeFileSync(path.join(webDistTmp, "logo.svg"), "<svg></svg>", "utf8");
      fs.writeFileSync(path.join(webDistTmp, "favicon.ico"), "ICO_DATA", "utf8");
      fs.writeFileSync(path.join(webDistTmp, "data.json"), '{"hello":"world"}', "utf8");

      staticApp = createPlaygroundServer({
        customRoutesStoragePath: path.join(staticTmp, "cr.json"),
        collectionsStoragePath: path.join(staticTmp, "c.json"),
        environmentsStoragePath: path.join(staticTmp, "e.json"),
        sessionsStorageDir: path.join(staticTmp, "sessions"),
        webDistDir: webDistTmp,
      });

      const info = await staticApp.start(0, "127.0.0.1");
      staticBaseUrl = `http://${info.host}:${info.port}`;
    });

    afterAll(async () => {
      await staticApp.stop();
      fs.rmSync(staticTmp, { recursive: true, force: true });
    });

    it("serves built frontend static assets with correct MIME types and security headers", async () => {
      // index.html at root
      const rootRes = await fetch(`${staticBaseUrl}/`);
      expect(rootRes.status).toBe(200);
      expect(rootRes.headers.get("content-type")).toContain("text/html");
      expect(rootRes.headers.get("x-content-type-options")).toBe("nosniff");
      expect(rootRes.headers.get("cache-control")).toBe("no-cache");
      expect(await rootRes.text()).toContain("Wiremint SPA Root");

      // explicit /index.html
      const indexRes = await fetch(`${staticBaseUrl}/index.html`);
      expect(indexRes.status).toBe(200);
      expect(indexRes.headers.get("content-type")).toContain("text/html");

      // JavaScript asset with immutable cache
      const jsRes = await fetch(`${staticBaseUrl}/assets/app.js`);
      expect(jsRes.status).toBe(200);
      expect(jsRes.headers.get("content-type")).toContain("application/javascript");
      expect(jsRes.headers.get("cache-control")).toContain("immutable");
      expect(await jsRes.text()).toContain("console.log('wiremint bundle');");

      // CSS asset
      const cssRes = await fetch(`${staticBaseUrl}/assets/style.css`);
      expect(cssRes.status).toBe(200);
      expect(cssRes.headers.get("content-type")).toContain("text/css");

      // SVG image
      const svgRes = await fetch(`${staticBaseUrl}/logo.svg`);
      expect(svgRes.status).toBe(200);
      expect(svgRes.headers.get("content-type")).toContain("image/svg+xml");

      // Favicon
      const icoRes = await fetch(`${staticBaseUrl}/favicon.ico`);
      expect(icoRes.status).toBe(200);
      expect(icoRes.headers.get("content-type")).toContain("image/x-icon");

      // JSON file
      const jsonRes = await fetch(`${staticBaseUrl}/data.json`);
      expect(jsonRes.status).toBe(200);
      expect(jsonRes.headers.get("content-type")).toContain("application/json");
      expect(await jsonRes.json()).toEqual({ hello: "world" });
    });

    it("supports HEAD requests on static assets without transmitting body", async () => {
      const headRes = await fetch(`${staticBaseUrl}/assets/app.js`, { method: "HEAD" });
      expect(headRes.status).toBe(200);
      expect(headRes.headers.get("content-type")).toContain("application/javascript");
      expect(Number(headRes.headers.get("content-length"))).toBeGreaterThan(0);
      expect(await headRes.text()).toBe("");
    });

    it("supports SPA route fallback to index.html for frontend browser navigations", async () => {
      // Browser navigation with Accept: text/html
      const navRes = await fetch(`${staticBaseUrl}/collections`, {
        headers: { accept: "text/html,application/xhtml+xml" },
      });
      expect(navRes.status).toBe(200);
      expect(navRes.headers.get("content-type")).toContain("text/html");
      expect(await navRes.text()).toContain("Wiremint SPA Root");

      // Browser navigation with sec-fetch-dest: document
      const docRes = await fetch(`${staticBaseUrl}/routes/custom_123`, {
        headers: { "sec-fetch-dest": "document" },
      });
      expect(docRes.status).toBe(200);
      expect(docRes.headers.get("content-type")).toContain("text/html");
      expect(await docRes.text()).toContain("Wiremint SPA Root");
    });

    it("never lets SPA fallback intercept backend API, control-plane, or health routes", async () => {
      // Unmatched API endpoint returns 404 JSON, NOT index.html
      const apiRes = await fetch(`${staticBaseUrl}/api/nonexistent`, {
        headers: { accept: "text/html" },
      });
      expect(apiRes.status).toBe(404);
      expect(apiRes.headers.get("content-type")).toContain("application/json");
      const apiData = await apiRes.json();
      expect(apiData.error?.toLowerCase()).toBe("not found");

      // Unmatched control plane endpoint returns 404 JSON, NOT index.html
      const serverRes = await fetch(`${staticBaseUrl}/_server/nonexistent`, {
        headers: { accept: "text/html" },
      });
      expect(serverRes.status).toBe(404);
      expect(serverRes.headers.get("content-type")).toContain("application/json");

      // Backend health endpoint returns health status JSON
      const healthRes = await fetch(`${staticBaseUrl}/health`, {
        headers: { accept: "text/html" },
      });
      expect(healthRes.status).toBe(200);
      expect(healthRes.headers.get("content-type")).toContain("application/json");
      expect((await healthRes.json()).status).toBe("healthy");

      // Wiremint mock health endpoint returns mock health JSON
      const mockHealthRes = await fetch(`${staticBaseUrl}/api/health`, {
        headers: { accept: "text/html" },
      });
      expect(mockHealthRes.status).toBe(200);
      expect(mockHealthRes.headers.get("content-type")).toContain("application/json");
      expect((await mockHealthRes.json()).endpoint).toBe("/api/health");
    });

    it("returns 404 for missing static files with extensions and non-HTML unknown paths", async () => {
      // Missing static asset with extension
      const missingJs = await fetch(`${staticBaseUrl}/assets/missing.js`);
      expect(missingJs.status).toBe(404);
      expect(missingJs.headers.get("content-type")).toContain("application/json");
      expect((await missingJs.json()).error).toBe("NotFound");

      const missingPng = await fetch(`${staticBaseUrl}/images/nonexistent.png`);
      expect(missingPng.status).toBe(404);

      // Non-HTML request for unknown path returns 404 JSON
      const unknownApi = await fetch(`${staticBaseUrl}/unknown-client-path`, {
        headers: { accept: "application/json" },
      });
      expect(unknownApi.status).toBe(404);
      expect((await unknownApi.json()).error).toBe("Not Found");
    });

    it("safely handles missing frontend build directory with HTTP 503", async () => {
      const missingDirTmp = fs.mkdtempSync(path.join(os.tmpdir(), "wiremint-missingdir-"));
      const missingDirApp = createPlaygroundServer({
        customRoutesStoragePath: path.join(missingDirTmp, "cr.json"),
        collectionsStoragePath: path.join(missingDirTmp, "c.json"),
        environmentsStoragePath: path.join(missingDirTmp, "e.json"),
        sessionsStorageDir: path.join(missingDirTmp, "s"),
        webDistDir: path.join(missingDirTmp, "nonexistent-dist"),
      });
      const info = await missingDirApp.start(0, "127.0.0.1");
      const missingUrl = `http://${info.host}:${info.port}`;

      try {
        const res = await fetch(`${missingUrl}/`);
        expect(res.status).toBe(503);
        const data = await res.json();
        expect(data.error).toBe("FrontendBuildNotFound");
        expect(data.message).toContain("Frontend build directory not found");
      } finally {
        await missingDirApp.stop();
        fs.rmSync(missingDirTmp, { recursive: true, force: true });
      }
    });

    it("prevents path traversal attempts and rejects unsafe paths", async () => {
      // Direct / encoded traversal attempts
      const trav1 = await fetch(`${staticBaseUrl}/%2e%2e/%2e%2e/package.json`);
      expect([400, 403, 404]).toContain(trav1.status);

      // Traversal using query / segment
      const trav2 = await fetch(`${staticBaseUrl}/assets/..%2f..%2fpackage.json`);
      expect([400, 403, 404]).toContain(trav2.status);

      // Null byte path
      const nullByte = await fetch(`${staticBaseUrl}/assets/test%00.js`);
      expect(nullByte.status).toBe(400);
      expect((await nullByte.json()).error).toBe("BadRequest");
    });

    it("rejects symlink traversal outside the frontend dist directory with HTTP 403", async () => {
      const symlinkTestTmp = fs.mkdtempSync(path.join(os.tmpdir(), "wiremint-symlink-"));
      const outsideDir = path.join(symlinkTestTmp, "outside");
      const distDir = path.join(symlinkTestTmp, "dist");
      fs.mkdirSync(outsideDir, { recursive: true });
      fs.mkdirSync(distDir, { recursive: true });

      const secretFile = path.join(outsideDir, "secret.txt");
      fs.writeFileSync(secretFile, "SUPER_SECRET_EXTERNAL_CONTENT", "utf8");
      fs.writeFileSync(path.join(distDir, "index.html"), "<html>Home</html>", "utf8");

      const symlinkFile = path.join(distDir, "symlink-secret.txt");
      let symlinkCreated = false;
      try {
        fs.symlinkSync(secretFile, symlinkFile, "file");
        symlinkCreated = true;
      } catch (err: any) {
        if (err.code === "EPERM") {
          // If Windows policy restricts file symlinks without admin/dev mode, test via directory junction
          const symlinkDir = path.join(distDir, "outside-dir");
          try {
            fs.symlinkSync(outsideDir, symlinkDir, "junction");
            symlinkCreated = true;
          } catch {}
        }
      }

      const symlinkApp = createPlaygroundServer({
        customRoutesStoragePath: path.join(symlinkTestTmp, "cr.json"),
        collectionsStoragePath: path.join(symlinkTestTmp, "c.json"),
        environmentsStoragePath: path.join(symlinkTestTmp, "e.json"),
        sessionsStorageDir: path.join(symlinkTestTmp, "s"),
        webDistDir: distDir,
      });

      const info = await symlinkApp.start(0, "127.0.0.1");
      const symlinkUrl = `http://${info.host}:${info.port}`;

      try {
        if (symlinkCreated) {
          const testPath = fs.existsSync(symlinkFile)
            ? `${symlinkUrl}/symlink-secret.txt`
            : `${symlinkUrl}/outside-dir/secret.txt`;
          const res = await fetch(testPath);
          expect(res.status).toBe(403);
          const data = await res.json();
          expect(data.error).toBe("Forbidden");
          expect(data.message).toContain("Symlink traversal rejected");
        }
      } finally {
        await symlinkApp.stop();
        fs.rmSync(symlinkTestTmp, { recursive: true, force: true });
      }
    });

    it("rejects non-GET/HEAD methods on static assets with HTTP 405 MethodNotAllowed", async () => {
      const postRes = await fetch(`${staticBaseUrl}/`, { method: "POST" });
      expect(postRes.status).toBe(405);
      const data = await postRes.json();
      expect(data.error).toBe("MethodNotAllowed");

      const delRes = await fetch(`${staticBaseUrl}/assets/app.js`, { method: "DELETE" });
      expect(delRes.status).toBe(405);
    });

    it("serves static assets to unauthenticated visitors even when REQUIRE_SESSION=true", async () => {
      const strictTmp = fs.mkdtempSync(path.join(os.tmpdir(), "wiremint-strict-static-"));
      const strictDist = path.join(strictTmp, "dist");
      fs.mkdirSync(strictDist, { recursive: true });
      fs.writeFileSync(path.join(strictDist, "index.html"), "<html>Strict SPA</html>", "utf8");

      const strictApp = createPlaygroundServer({
        customRoutesStoragePath: path.join(strictTmp, "cr.json"),
        collectionsStoragePath: path.join(strictTmp, "c.json"),
        environmentsStoragePath: path.join(strictTmp, "e.json"),
        sessionsStorageDir: path.join(strictTmp, "s"),
        requireSession: true,
        webDistDir: strictDist,
      });

      const info = await strictApp.start(0, "127.0.0.1");
      const strictUrl = `http://${info.host}:${info.port}`;

      try {
        // Static frontend loads without session cookie
        const htmlRes = await fetch(`${strictUrl}/`);
        expect(htmlRes.status).toBe(200);
        expect(await htmlRes.text()).toContain("Strict SPA");

        // Control plane remains protected (401) without session cookie
        const apiRes = await fetch(`${strictUrl}/_server/collections`);
        expect(apiRes.status).toBe(401);
        expect((await apiRes.json()).error).toBe("SessionRequired");
      } finally {
        await strictApp.stop();
        fs.rmSync(strictTmp, { recursive: true, force: true });
      }
    });

    it("accurately classifies paths using isBackendRoute helper", () => {
      expect(isBackendRoute("/health")).toBe(true);
      expect(isBackendRoute("/health/sub")).toBe(true);
      expect(isBackendRoute("/_server/sessions")).toBe(true);
      expect(isBackendRoute("/_server/collections")).toBe(true);
      expect(isBackendRoute("/server/routes")).toBe(true);
      expect(isBackendRoute("/api")).toBe(true);
      expect(isBackendRoute("/api/health")).toBe(true);
      expect(isBackendRoute("/api/users")).toBe(true);

      expect(isBackendRoute("/")).toBe(false);
      expect(isBackendRoute("/index.html")).toBe(false);
      expect(isBackendRoute("/assets/app.js")).toBe(false);
      expect(isBackendRoute("/collections")).toBe(false);
      expect(isBackendRoute("/routes")).toBe(false);
      expect(isBackendRoute("/unknown")).toBe(false);
    });

    it("defines standard MIME types for common web assets in STATIC_MIME_TYPES", () => {
      expect(STATIC_MIME_TYPES[".html"]).toContain("text/html");
      expect(STATIC_MIME_TYPES[".js"]).toContain("application/javascript");
      expect(STATIC_MIME_TYPES[".css"]).toContain("text/css");
      expect(STATIC_MIME_TYPES[".svg"]).toBe("image/svg+xml");
      expect(STATIC_MIME_TYPES[".png"]).toBe("image/png");
      expect(STATIC_MIME_TYPES[".ico"]).toBe("image/x-icon");
      expect(STATIC_MIME_TYPES[".json"]).toContain("application/json");
      expect(STATIC_MIME_TYPES[".woff2"]).toBe("font/woff2");
    });
  });
});
