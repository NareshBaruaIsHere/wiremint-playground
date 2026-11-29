# Wiremint Capability Audit & Matrix

This document provides a comprehensive audit of the published TypeScript API mocking and network simulation package `@nareshbarua/wiremint` (version `0.1.0`), evaluated for the Wiremint Playground.

## Package Summary

- **Package Name**: `@nareshbarua/wiremint`
- **Published Version**: `0.1.0`
- **License**: MIT
- **Engine Requirement**: Node.js `>= 22.0.0`
- **Public Exports**:
  - `.` (`dist/index.js`, `dist/index.d.ts`)
  - `./config` (`dist/config/index.js`, `dist/config/index.d.ts`)
  - `./testing` (`dist/testing/index.js`, `dist/testing/index.d.ts`)
  - `./testing/vitest` (`dist/testing/vitest/index.js`, `dist/testing/vitest/index.d.ts`)
- **CLI Binary**: `dist/cli/index.js` (`wiremint`)

---

## Detailed Capability Matrix

| Feature Domain | Verified Available API | Playground Usage | Limitations & Missing Capabilities |
|---|---|---|---|
| **Instance Creation & Lifecycle** | `createWiremint(options?)`, `createWiremint.fromConfig(pathOrOptions?)`, `app.listen({ port, host })`, `app.close()`, `app.handleRequest(req, res)` | Backend can initialize isolated instances programmatically or load config files; can run as standalone HTTP server or embed via `handleRequest(req, res)`. | Port binding cannot be rebound dynamically without closing and reopening. `app.handleRequest()` requires an external HTTP server instance. |
| **Route Registration** | `app.get()`, `app.post()`, `app.put()`, `app.patch()`, `app.delete()`, `app.options()` | Playground UI can submit endpoint definitions that the backend registers on a Wiremint instance. | **Dynamic route removal is not supported**: Wiremint has no `app.removeRoute()` or `app.deleteRoute()`. Attempting to register an existing method + path throws `RouteError("Route already registered")`. Dynamic editing requires creating a new instance or maintaining a routing proxy. |
| **Route Discovery** | `app.routes()` returning `{ method: HTTPMethod, path: string }[]` | Playground UI displays registered mock endpoints in a sidebar or table. | `app.routes()` returns paths relative to `basePath` (without prepending `basePath`), and only returns `{ method, path }`. It does not expose handlers, attached scenario configs, sequential responses, or simulation options. |
| **Network Simulation** | `app.setSimulation(config \| boolean \| null)`, `app.getSimulation()`, route options `{ simulation: { latency, failure, timeout, connection } }` | Playground can toggle latency, error rate, timeouts, and connection drops on the fly via UI controls. | Global `app.setSimulation()` affects **all requests** hitting that instance. Multi-tenant simulation overrides require session-scoped isolation or request-level isolation. |
| **Scenarios & Stateful Mocking** | `app.scenario(id, def)`, `app.setScenario(id)`, `app.getScenario()`, `app.listScenarios()`, `app.resetScenario(id?)`, `app.resetAllScenarios()`, `app.clearScenario()`, `ctx.scenario.state` | Playground users can select scenarios, inspect state keys, and reset scenarios with one click. | HTTP header (`x-wiremint-scenario`) and query param (`?__scenario=...`) are request-scoped; however, global scenario state (`app.setScenario`) is shared across all callers of that instance. State is purely in-memory and lost on restart. |
| **Sequential Responses** | `SequenceConfig`: `{ sequence: [...], afterEnd: "repeat-last" \| "cycle" }` | Testing polling loops, progress counters, or transient failure recovery. | Counter state is managed internally in `SequenceManager` keyed by `${routeKey}:${scenarioId}`. Cannot inspect current sequence index externally without triggering the request. |
| **Middleware Pipeline** | `app.use(middleware)`, `app.use(pathPrefix, middleware)`, `ctx.setHeader()`, `ctx.getHeader()`, `ctx.statusCode`, `ctx.responseBody` | Injecting custom headers, request logging, authentication gates, and CORS headers. | Middleware cannot be dynamically unregistered or cleared from a running `WiremintInstance` (no `app.clearMiddleware()`). |
| **Request Inspection & History** | `app.inspect()` -> `RequestInspector`: `.getRequests(filter?)`, `.getRequest(id)`, `.stats()`, `.deleteRequest(id)`, `.clear()`, `.size` | Real-time traffic log table in the Playground, request detail inspector, aggregate charts (status distribution, duration). | Inspection history is bounded FIFO (default 1000 items) in memory. Old records are evicted automatically. |
| **Lifecycle Events** | `app.on(event, listener)`, `app.off(event, listener)` (`request:start`, `request:match`, `request:success`, `request:error`, `request:complete`, `listener:error`) | Backend can stream live traffic events to browser via Server-Sent Events (SSE) or WebSockets in future milestones. | Events fire in-process on the backend. Browser cannot directly subscribe without backend transport. |
| **CORS & Browser Accessibility** | Middleware `app.use()` can set headers. Built-in fallback OPTIONS returns 204 with methods/headers. | Browser can execute direct `fetch()` requests against mock endpoints. | **Wiremint does NOT emit `Access-Control-Allow-Origin: *` by default.** Fallback preflight OPTIONS only permits `Content-Type`. Middleware or reverse proxy is mandatory for cross-origin browser usage. |
| **Declarative Config Engine** | `defineConfig`, `loadConfig`, `applyConfig`, `resolveConfig`, environment variables (`WIREMINT_PORT`, `WIREMINT_BASE_PATH`) | Exporting/importing playground scenarios and mock rules as standard `wiremint.config.ts` or `.json`. | Multiple config files in same folder throw an ambiguity error. |
| **In-Process Testing Toolkit** | `@nareshbarua/wiremint/testing`: `createWiremintTestClient`, `expectStatus`, `expectJson`, `presets`, `InProcessRequest/Response` | Running automated tests in backend test runner (Vitest) without opening network ports. | Designed for Node.js test runners; cannot run inside browser DOM sandbox directly. |
| **Vitest Matchers** | `@nareshbarua/wiremint/testing/vitest`: `wiremintMatchers` | First-class Vitest assertions with TypeScript autocomplete (`expect(res).toHaveStatus(200)`). | N/A (works out-of-the-box with `expect.extend(wiremintMatchers)`). |
| **CLI & Local Control Plane** | Binary `wiremint`, commands: `dev`, `routes`, `doctor`, `inspect`, `scenario` | Developer CLI tool for local mock server development. | Control plane binds to `127.0.0.1` with ephemeral 32-byte bearer tokens stored in `.wiremint/runtime.json`. Must never be exposed directly to browsers. |
| **Safe Template Interpolation** | `@nareshbarua/wiremint/config`: `interpolateValue(val, context, options?)` | Dynamically interpolates `{{params.id}}`, `{{query.param}}`, `{{headers.key}}`, `{{requestId}}` into custom response JSON. | AST-based string replacement only; intentionally does not execute arbitrary JavaScript expressions or code. |

---

## Critical Audit Discoveries

1. **Route Immutability on an Active Instance**:
   `Router.register()` throws `RouteError("Route already registered: METHOD PATH")` if a route with the same method and path already exists. There is no `app.removeRoute()` or `app.updateRoute()`.
   *Implication for Playground*: If a user edits or deletes an endpoint in the UI, re-registering on `app[method]()` crashes. The Playground solves this by registering a `CustomRouteRegistry` dynamic dispatcher inside Wiremint's `wiremint.use(...)` middleware, enabling hot add, edit, disable, and delete without server restarts or package modification.

2. **CORS Headers Require Middleware or Proxy**:
   Wiremint does not include `Access-Control-Allow-Origin` out-of-the-box. The backend server wrapping Wiremint must inject CORS headers or attach global middleware.

3. **Multi-User Isolation**:
   Because `WiremintInstance` maintains in-memory state stores, request history, and global scenario/simulation states, multiple concurrent browser visitors sharing a single global `WiremintInstance` would interfere with each other. Wiremint Playground should support session-scoped instances or request-scoped routing (`x-wiremint-scenario`).

4. **Dynamic Route Capability Audit Summary (M05 Phase 1)**:
   - **Runtime Registration**: Yes, supported, but immutable once registered on the instance.
   - **Supported HTTP Methods**: All standard verbs: `GET`, `POST`, `PUT`, `PATCH`, `DELETE`, `OPTIONS`.
   - **Parameterized Paths**: Supported via `:param` path tokens.
   - **Removing / Replacing Routes**: **Not supported** by `@nareshbarua/wiremint@0.1.0`. Addressed safely via the Playground Dispatcher middleware.
   - **Query Parameters**: Fully supported via `ctx.query`.
   - **Template Interpolation**: Supported via verified `@nareshbarua/wiremint/config` `interpolateValue()`.
   - **Live Updates Without Restart**: Enabled by Playground-level custom route registry.

5. **Collections & Environment Management Audit (M06)**:
   - **Collections & Saved Requests**:
     - Not provided natively by `@nareshbarua/wiremint` package (Wiremint is a server-side engine, not a GUI workbench).
     - Playground implements `CollectionRegistry` on the backend with atomic persistence to `data/collections.json`.
     - Preserves full request definitions (method, URL with templates, params, headers, body, authType, description) and supports duplication.
   - **Environment Variables & Interpolation**:
     - Variable syntax `{{variableName}}` resolved across URL, query parameters, headers, and request body.
     - Safe non-evaluating regex interpolation algorithm ensures no code execution or security bypass.
     - Unresolved tokens preserved while UI shows missing variable diagnostics.
     - Sensitive variables (`isSecret: true`) masked in UI with `••••••••` and redacted in audit logs.
   - **Response Extraction & Request Chaining**:
     - Structured JSON path traversal supporting dot notation (`auth.token`) and bracket notation (`items[0].id`).
     - Extracts values directly from Response Inspector into environment variables for sequential API chaining.

