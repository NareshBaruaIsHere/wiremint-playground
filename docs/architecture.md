# Wiremint Playground Architecture

## Overview

Wiremint Playground is an interactive web-based workbench for testing, configuring, and exploring the `@nareshbarua/wiremint` mocking and network simulation engine.

## Monorepo Layout

We use a modern `pnpm` workspace with TypeScript:

```
wiremint-playground/
├── apps/
│   ├── web/                     # React 19 + TypeScript + Vite frontend
│   │   ├── src/
│   │   │   ├── App.tsx          # Playground UI and interaction panel
│   │   │   ├── main.tsx         # Application entrypoint
│   │   │   └── App.test.tsx     # Vitest component/logic tests
│   │   ├── vite.config.ts       # Vite config with dev proxy
│   │   └── package.json
│   │
│   └── server/                  # Node.js + TypeScript backend
│       ├── src/
│       │   ├── wiremint.ts      # Wiremint instance factory and route registration
│       │   ├── server.ts        # HTTP server with CORS, health, and proxying
│       │   └── index.ts         # Server entrypoint with CLI/daemon runner
│       ├── tests/
│       │   └── server.test.ts   # Integration & Wiremint test client test suite
│       └── package.json
│
├── docs/                        # Architectural specifications and capability audits
│   ├── capabilities.md
│   └── architecture.md
│
├── scripts/
│   └── verify-e2e.mjs           # Standalone verification script
│
├── package.json                 # Workspace root scripts
├── pnpm-workspace.yaml          # pnpm workspace definition
└── tsconfig.base.json           # Shared base TypeScript configuration
```

---

## Architectural Decisions & Reasoning

### 1. Backend-Owned Wiremint Instance
- **Decision**: The Node.js backend (`apps/server`) owns and manages the `WiremintInstance`.
- **Reasoning**:
  - `@nareshbarua/wiremint` depends on Node.js standard libraries (`node:http`, `node:crypto`, `node:stream`).
  - Running Wiremint in the backend ensures safety: internal control plane secrets, file system access, and server bindings are never exposed to the browser.
  - The frontend communicates with the backend exclusively via standard HTTP.

### 2. Embedded Server Execution via `wiremint.handleRequest(req, res)`
- **Decision**: The backend HTTP server intercepts requests:
  - System/control requests (e.g. `GET /health`) are handled directly by the backend.
  - Mock API requests (`/api/*`) are passed directly into `wiremint.handleRequest(req, res)`.
- **Reasoning**:
  - Avoids port sprawl (running two separate servers on two ports).
  - Guarantees seamless CORS handling for browser visitors without manual port configuration.
  - Retains all internal Wiremint routing, middleware, latency simulation, and scenario resolution capabilities.

### 3. Multi-User Isolation Strategy
- **Challenge**: A shared singleton Wiremint instance shares global scenario state (`app.setScenario`), sequence counters, and simulation overrides (`app.setSimulation`). If User A activates "server-outage", User B would experience 503 errors.
- **Planned Solutions**:
  1. **Request-Scoped Scenarios**: For lightweight isolation, users pass the `x-wiremint-scenario` HTTP header or `?__scenario=...` query parameter. Wiremint natively resolves scenarios request-by-request without altering global state.
  2. **Session-Scoped Wiremint Instances (Future Milestones)**: For full isolation (custom routes, private request inspection history, custom network simulation), the backend will maintain an ephemeral pool of `WiremintInstance` objects keyed by a visitor Session ID (cookie or `X-Session-ID` header) with automated TTL eviction.

### 4. Testing Framework
- **Decision**: Vitest across both `apps/server` and `apps/web`.
- **Reasoning**:
  - Native ESM support matches Wiremint's package type (`"type": "module"`).
  - High speed, seamless TypeScript support via Vite/esbuild.
  - Direct integration with `@nareshbarua/wiremint/testing` (`createWiremintTestClient`) and `@nareshbarua/wiremint/testing/vitest` (`wiremintMatchers`).
  - Playwright will be introduced for cross-browser end-to-end testing in subsequent milestones.

---

## Milestone 04 Additions: Scenario Studio & Request Inspector

### 5. Scenario Studio Architecture
- **Backend Scenario Definition**:
  - Registered via `wiremint.scenario(id, definition)` on the backend instance.
  - Predefined scenarios: `normal`, `empty-state`, `slow-network`, `server-error`, `offline`, and `maintenance`.
  - Route handlers are declared with `scenarios: { ... }` targets on `/health`, `/users` (GET & POST), and `/delayed`.
- **Dual Switching Mode**:
  1. **Global Instance Switching**: `POST /_server/scenarios/active` invokes `wiremint.setScenario(id)`, updating the active scenario for the server instance.
  2. **Request-Scoped Overrides**: Individual requests carry `x-wiremint-scenario: <id>` or `?__scenario=<id>`, which take precedence over the global active scenario without mutating server state for other clients.
- **Reset to Baseline**: `POST /_server/scenarios/reset` calls `wiremint.clearScenario()` and `wiremint.resetAllScenarios()`.

### 6. Request Inspector Architecture
- **Engine-Level Capture**:
  - Uses Wiremint's built-in `app.inspect()` (`RequestInspector`), backed by a FIFO circular buffer (capacity: 1000 records).
  - Captures method, URL, normalized path, query params, matched route, active scenario, timing/duration, status code, outcome, request body, and response body.
- **Sensitive Credential Redaction**:
  - Headers matching sensitive keys (`authorization`, `cookie`, `x-api-key`, `api-key`, `token`, `secret`, `password`) are automatically redacted to `[REDACTED]` prior to storage and serialization.
- **Control Endpoints**:
  - `GET /_server/requests`: Filtered querying (by method, status, outcome, scenario, limit, search).
  - `GET /_server/requests/:id`: Specific request lookup.
  - `GET /_server/requests/stats`: Aggregate traffic metrics.
  - `DELETE /_server/requests`: History purge.
- **UI Interaction**:
  - Responsive list/drawer workbench with real-time auto-refresh, quick filter pills, and a one-click "Replay in Workbench" button to load captured requests directly into the Request Builder.

---

## Milestone 05 Additions: Dynamic Route Builder & Mock API Studio

### 7. Dynamic Custom Route Architecture & Registry

#### The Wiremint Router Limitation
- **SDK Reality**: Wiremint's internal `Router` registers routes immutably via `Router.register()`. Re-registering an existing method and path throws `RouteError("Route already registered: METHOD PATH")`. The published SDK contains no `removeRoute()`, `updateRoute()`, or route eviction mechanisms.
- **Playground Solution**: Rather than attempting unsupported router mutations or modifying the published package, the Playground implements an in-memory `CustomRouteRegistry` coupled with Wiremint's official middleware pipeline (`wiremint.use(...)`).

#### Dynamic Dispatcher Pattern
- **Interception Pipeline**: A global middleware queries the `CustomRouteRegistry` before Wiremint evaluates its static routes.
- **Execution Flow**:
  1. Incoming HTTP request reaches `wiremint.handleRequest(req, res)`.
  2. The custom route registry matches the incoming HTTP method and path against active custom routes (including parameterized `:param` segments).
  3. If an enabled custom route matches:
     - Applies optional simulated delay (`delayMs`).
     - Injects custom response status code (`statusCode`) and custom response headers (`headers`).
     - Performs safe template interpolation using Wiremint's official `interpolateValue` from `@nareshbarua/wiremint/config`.
     - Assigns `ctx.responseBody` and yields execution without calling `next()`.
  4. Wiremint’s core engine finalizes the HTTP response and automatically records the full transaction in `RequestInspector`.
  5. If no enabled custom route matches, `await next()` passes control to Wiremint's static mock routes (`/api/health`, `/api/users`, etc.) or yields 404.

#### Live CRUD Without Server Restarts
Because route lookup happens dynamically in the middleware on every request, creating, updating, toggling (`enabled: false`), or deleting custom routes takes effect immediately without restarting the backend process.

#### Parameterized Paths & Safe Interpolation
- Route patterns with `:param` segments (e.g. `/api/products/:id`) dynamically bind path tokens to `params[paramName]`.
- Response JSON templates support safe placeholder tokens:
  - `{{params.id}}`: Bound path parameter.
  - `{{query.category}}`: Query parameter from URL string.
  - `{{headers.authorization}}`: Incoming request header.
  - `{{requestId}}`: Unique request identifier.
- Interpolation uses `@nareshbarua/wiremint/config`'s AST-based `interpolateValue`—never arbitrary `eval` or executable JavaScript.

#### Local Development Persistence
- **Storage Location**: `data/custom-routes.json`.
- **Atomic File Writes**: Routes are serialized to a temporary `.tmp` file and atomically renamed with `fs.renameSync` to prevent corruption.
- **Startup Restoration**: The backend automatically loads persisted routes into the registry on startup.

---

## Milestone 06 Additions: Collections & Environment Manager

### 8. Collections & Saved Requests Architecture

#### Purpose & Capabilities
- **Collections**: Logical groups of saved API requests organized for automated workflows, testing sequences, and developer collaboration.
- **Saved Requests**: Full request definitions preserving HTTP method, parameterized or templated URL, query parameters, custom headers, request bodies, authentication type, and optional notes/descriptions.
- **Backend Registry**: In-memory `CollectionRegistry` maintaining collections and requests with unique IDs, created/updated timestamps, and folder organization.
- **Live Persistence**: Serialized to `data/collections.json` using atomic file writes (`.tmp` + `fs.renameSync`), with automated seeding of "Wiremint Starter Kit" containing verified example requests.

#### Control Endpoints
- `GET /_server/collections`: List all collections with their saved requests.
- `POST /_server/collections`: Create a new collection.
- `GET /_server/collections/:id`: Fetch collection details.
- `PUT /_server/collections/:id`: Update collection name or description.
- `DELETE /_server/collections/:id`: Delete collection and all contained requests.
- `POST /_server/collections/:id/requests`: Save a new request into collection.
- `PUT /_server/collections/:id/requests/:reqId`: Update saved request configuration.
- `DELETE /_server/collections/:id/requests/:reqId`: Delete saved request.
- `POST /_server/collections/:id/requests/:reqId/duplicate`: Clone saved request.

---

### 9. Environment Manager & Variable Interpolation

#### Multi-Environment Scopes
- Predefined out-of-the-box environments:
  - **Local**: Targeting local backend dev server (`http://127.0.0.1:4000`).
  - **Development**: Targeting development cloud cluster (`https://dev.example.com`).
  - **Production**: Targeting production cloud endpoint (`https://api.example.com`).
- Custom environments can be created, edited, duplicated, or deleted dynamically.
- Global active environment selector in topbar synchronizes across UI and backend.

#### Variable Scoping & Secret Protection
- Environment variables comprise:
  - `key`: Variable identifier (e.g. `baseUrl`, `authToken`, `apiKey`).
  - `value`: Variable string value.
  - `enabled`: Boolean toggle to activate or deactivate without deleting.
  - `isSecret`: Boolean flag to mask values in UI with `••••••••` and redact in logs/exports.

#### Safe Variable Interpolation (No `eval`)
- Interpolation syntax: `{{variableName}}` supported across URL, query parameters, request headers, and request body.
- Replaced via strict regular expression matching: `/\{\{([a-zA-Z0-9_.-]+)\}\}/g`.
- Never executes code, `eval()`, or `new Function()`.
- Unresolved tokens remain intact (e.g. `{{unknown}}` is preserved) while warning indicators alert the user to missing variables.
- Dual-tier resolution:
  - **Client-Side Live Preview**: Instant feedback banner in Request Builder displaying resolved URL and missing variable warnings in real-time.
  - **Server-Side Preview**: `POST /_server/environments/interpolate` validates multi-field template payloads and returns applied/missing variable diagnostics.
- Saved requests retain template tokens (e.g. `{{baseUrl}}/api/users`) rather than hardcoded URLs, ensuring portable collection exports across environments.

---

### 10. Request Chaining & Response Extraction

#### Mechanism
- Seamless hand-off from previous API responses to subsequent requests without scripting.
- From Response Inspector, users click **Extract Variable**.
- Safely parses JSON response payloads using safe dot and bracket notation traversal:
  - `data.token`: Nested object access.
  - `users[0].id`: Array indexed access.
  - `session.user.role`: Multi-level object hierarchies.
- Real-time client-side extraction preview displays the resolved value as the user types the path expression.
- Submitting writes the extracted value directly into the active environment via `POST /_server/environments/extract-variable`.
- Subsequent requests referencing `{{token}}` or `{{userId}}` immediately consume the freshly extracted value.



