# Wiremint Playground

[![Live Demo](https://img.shields.io/badge/Live%20Demo-wiremint--playground.onrender.com-10b981?style=flat-square)](https://wiremint-playground.onrender.com)
[![npm @nareshbarua/wiremint](https://img.shields.io/npm/v/@nareshbarua/wiremint?style=flat-square&label=%40nareshbarua%2Fwiremint)](https://www.npmjs.com/package/@nareshbarua/wiremint)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg?style=flat-square)](LICENSE)

> **Live Demo:** [https://wiremint-playground.onrender.com](https://wiremint-playground.onrender.com)

An interactive, dark-first API mocking and network simulation workbench powered by the [`@nareshbarua/wiremint`](https://www.npmjs.com/package/@nareshbarua/wiremint) (`0.1.0`) TypeScript SDK.

---

## 1. Live Demo

Try the hosted workbench directly at **[https://wiremint-playground.onrender.com](https://wiremint-playground.onrender.com)**.

> [!NOTE]
> The public demo runs on **Render Free** as a single-origin Node.js service:
> - **Cold Starts**: The instance spins down after inactivity and may take 30–50 seconds to wake up on the first request.
> - **Ephemeral Demo Data**: Custom routes, collections, and environments in the public demo are temporary and reset when idle sessions expire or when the container sleeps, restarts, or redeploys.

---

## 2. Screenshots

![Wiremint Playground Workbench](docs/images/wiremint-playground.png)

---

## 3. Project Overview

Wiremint Playground provides a visual control plane and HTTP workbench on top of the `@nareshbarua/wiremint` mocking engine. It is built for frontend, full-stack, and QA engineers who want to prototype mock endpoints and test real-world edge cases—slow networks, flaky 500s, timeouts, abrupt connection drops, and empty states—without waiting on a live backend.

---

## 4. Features

- **API Request Builder**: Dispatch requests with method selection, URL, query parameters, custom headers, and JSON payloads.
- **Network Simulation**: Configure fixed latency, jitter, HTTP failure injection, request timeouts, and abrupt TCP connection drops that affect live HTTP responses.
- **Scenario Studio**: Switch globally or per-request across 6 built-in scenarios (`normal`, `empty-state`, `slow-network`, `server-error`, `offline`, `maintenance`).
- **Request Inspector & cURL Export**: Inspect captured HTTP traffic with timing, status, headers, payloads, sensitive header redaction, and one-click **Copy as cURL**.
- **Dynamic Route Builder**: Create, edit, toggle, and delete custom mock routes (`GET`, `POST`, `PUT`, `PATCH`, `DELETE`) at runtime with parameterized paths and template interpolation (`{{params.*}}`, `{{query.*}}`, `{{requestId}}`, `{{scenario.*}}`).
- **Collections & Saved Requests**: Save, organize, search, duplicate, and load requests in collections.
- **Environments & Variable Interpolation**: Manage environments (`Local`, `Development`, `Production`, plus custom environments) with `{{variable}}` interpolation, missing-variable alerts, JSON path response extraction, and AES-256-GCM encryption for `isSecret` variables.
- **Response Inspection**: Formatted JSON response viewer with status badges, elapsed timing, response headers, and error notices.
- **Session Isolation & Security**: Per-session `WiremintInstance` isolation, signed `HttpOnly` cookies, origin/host validation, CSRF protection, and multi-layer rate limiting.

---

## 5. Tech Stack

- **Monorepo**: `pnpm` workspaces (`apps/web`, `apps/server`)
- **Backend**: Node.js (`node:http`), TypeScript, `@nareshbarua/wiremint` (`^0.1.0`), `tsup`, `tsx`
- **Frontend**: React 19, TypeScript, Vite 6, `lucide-react`
- **Testing**: Vitest (`happy-dom` for `apps/web`; Node HTTP integration + `@nareshbarua/wiremint/testing` for `apps/server`)

---

## 6. Architecture Overview

Wiremint Playground runs as a single-origin application in production: the Node.js backend serves the compiled React SPA (`apps/web/dist`), exposes the `/_server/*` control-plane API, and forwards `/api/*` traffic to per-session `@nareshbarua/wiremint` instances.

```text
wiremint-playground/
├── apps/
│   ├── server/                     # Node.js backend, static SPA server & Wiremint integration
│   │   ├── src/
│   │   │   ├── index.ts            # CLI entrypoint (PORT/HOST)
│   │   │   ├── server.ts           # HTTP server, /_server/* control plane, /api/*, static SPA serving
│   │   │   ├── wiremint.ts         # Wiremint instance, scenarios, custom-route middleware
│   │   │   ├── security.ts         # Origin/Host validation, HMAC tokens, RateLimiter, body limits
│   │   │   ├── sessionRegistry.ts  # Isolated per-session lifecycle, TTL cleanup, MAX_SESSIONS cap
│   │   │   ├── persistence.ts      # Serialized AtomicFileStore with safe flush/close
│   │   │   ├── cipher.ts           # AES-256-GCM encryption & redaction for secret variables
│   │   │   ├── simulation.ts       # Network simulation validation & UI state mapping
│   │   │   ├── customRoutes.ts     # Dynamic route registry + JSON persistence
│   │   │   ├── collections.ts      # Collections registry + Starter Kit seed
│   │   │   └── environments.ts     # Environments registry, interpolation, JSON extractor
│   │   └── tests/server.test.ts
│   └── web/                        # React 19 + Vite frontend
│       ├── src/
│       │   ├── App.tsx
│       │   ├── config.ts           # Same-origin production / local dev API base URL config
│       │   ├── components/         # collections, endpoints, environments, inspector, layout,
│       │   │                       # request, response, routes, scenarios, simulation
│       │   ├── styles/index.css
│       │   ├── types/playground.ts
│       │   └── utils/              # interpolation.ts, sessionClient.ts
│       └── vite.config.ts
├── data/                           # Runtime JSON persistence (gitignored, auto-seeded)
├── docs/                           # Architecture, capability, audit, milestone docs & images
├── scripts/                        # E2E and milestone verification scripts
├── package.json
├── pnpm-workspace.yaml
└── tsconfig.base.json
```

---

## 7. Getting Started

### Prerequisites

- **Node.js**: `>= 20`
- **pnpm**: Workspace package manager

---

## 8. Installation

Clone the repository and install workspace dependencies from the repository root:

```bash
git clone https://github.com/NareshBaruaIsHere/wiremint-playground.git
cd wiremint-playground
pnpm install
```

No `.env` file is required for local development.

---

## 9. Development

1. **Start the backend server** (runs on `http://127.0.0.1:4000` by default):

   ```bash
   pnpm --filter @wiremint-playground/server dev
   ```

2. **Start the frontend dev server** (in a separate terminal, runs on `http://localhost:5173`):

   ```bash
   pnpm --filter @wiremint-playground/web dev
   ```

3. Open `http://localhost:5173/` in your browser.

### Available Scripts

| Scope | Command | Description |
|---|---|---|
| **Root** | `pnpm start` | Start the compiled production server (`pnpm --filter @wiremint-playground/server start`) |
| **Root** | `pnpm build` | Build both backend (`tsup`) and frontend (`tsc && vite build`) |
| **Root** | `pnpm typecheck` | Run `tsc --noEmit` across all workspace packages |
| **Root** | `pnpm test` | Run Vitest suites across `apps/server` and `apps/web` |
| **Backend** | `pnpm --filter @wiremint-playground/server dev` | Start backend with `tsx watch src/index.ts` |
| **Backend** | `pnpm --filter @wiremint-playground/server start` | Run compiled backend (`node dist/index.js`) |
| **Backend** | `pnpm --filter @wiremint-playground/server build` | Bundle ESM + `.d.ts` into `apps/server/dist/` |
| **Backend** | `pnpm --filter @wiremint-playground/server typecheck` | Type-check backend source |
| **Backend** | `pnpm --filter @wiremint-playground/server test` | Run backend Vitest suite |
| **Frontend** | `pnpm --filter @wiremint-playground/web dev` | Start Vite dev server on port `5173` |
| **Frontend** | `pnpm --filter @wiremint-playground/web build` | Type-check and build production bundle to `apps/web/dist/` |
| **Frontend** | `pnpm --filter @wiremint-playground/web preview` | Preview built frontend bundle |
| **Frontend** | `pnpm --filter @wiremint-playground/web typecheck` | Type-check frontend source |
| **Frontend** | `pnpm --filter @wiremint-playground/web test` | Run frontend Vitest suite |

---

## 10. Usage

1. Select a built-in endpoint from the sidebar (`/health`, `/api/health`, `/api/users`, `/api/delayed`) or enter a custom URL in the request bar.
2. Adjust query params, headers, or JSON body and click **Send** (or press `Ctrl + Enter`).
3. Use the **Network Simulation** panel on the right to inject latency, jitter, failure rates, timeouts, or connection drops, and observe the effect on live responses.
4. Open **Route Builder** to register custom mock endpoints, **Collections** to save and organize requests, **Environments** to manage `{{variables}}` and encrypted secrets, and **Request History** to inspect traffic or copy requests as `cURL`.

---

## 11. API Examples

### Built-in Mock Endpoints

```bash
# Backend health check
curl http://127.0.0.1:4000/health

# Wiremint mock health
curl http://127.0.0.1:4000/api/health

# List or create mock users
curl http://127.0.0.1:4000/api/users
curl -X POST http://127.0.0.1:4000/api/users \
  -H "Content-Type: application/json" \
  -d '{"name":"Ada Lovelace","role":"admin"}'

# Delayed endpoint (useful for testing timeout simulation)
curl http://127.0.0.1:4000/api/delayed
```

### Hosted Session Initialization (`REQUIRE_SESSION=true`)

```bash
# Initialize a signed HttpOnly session cookie
curl -i -c cookies.txt -X POST https://wiremint-playground.onrender.com/_server/sessions

# Use the session cookie against control-plane or mock endpoints
curl -b cookies.txt https://wiremint-playground.onrender.com/api/health
```

---

## 12. Network Simulation

The **Network Simulation** panel directly controls Wiremint's `SimulationEngine` in real time (`GET /_server/simulation`, `POST /_server/simulation`, `POST /_server/simulation/reset`):

- **Fixed Latency (`ms`)**: Awaited before executing the mock route handler.
- **Latency Jitter (`ms`)**: Random uniform variance added or subtracted per request.
- **HTTP Failure Rate (`%`) & Status Code**: Bypasses the handler and returns a simulated error payload (e.g., `500`, `503`).
- **Timeout Threshold (`ms`)**: Triggers an HTTP `504` timeout when a route handler exceeds the configured threshold (such as `/api/delayed`).
- **Abrupt Connection Drops (`%`)**: Destroys the TCP socket before sending an HTTP response.
- **Presets**: `Normal (Clean)`, `Slow Mobile`, `Flaky Network`, and `Full Outage (503)`.

---

## 13. Scenario Studio

Switch responses globally via the Scenario Studio (`GET /_server/scenarios`, `POST /_server/scenarios/active`, `POST /_server/scenarios/reset`) or override per request using the `x-wiremint-scenario` header:

- `normal`
- `empty-state`
- `slow-network`
- `server-error`
- `offline`
- `maintenance`

```bash
curl -H "x-wiremint-scenario: server-error" http://127.0.0.1:4000/api/users
```

---

## 14. Security & Session Isolation

- **Per-Session Isolation**: Each hosted visitor receives an isolated `WiremintInstance` and separate registries (`customRoutes`, `collections`, `environments`) serialized with `AtomicFileStore` write queues.
- **Signed Session Cookies**: When `REQUIRE_SESSION=true`, sessions use HMAC-SHA256 signed `HttpOnly`, `SameSite=Lax` (`Secure` in production) cookies.
- **Secret Encryption**: `isSecret: true` environment variables are encrypted at rest with AES-256-GCM (`ENV_ENCRYPTION_KEY`) and masked in API responses and UI views.
- **Request & Transport Hardening**: Explicit `ALLOWED_ORIGINS` (no wildcard `*`), `Host` allowlisting (`ALLOWED_HOSTS`), `Sec-Fetch-Site: cross-site` rejection, 64 KB `Buffer` body limits (`413`), prototype pollution guards, and realpath-verified static file containment (`apps/server/src/server.ts`).
- **Abuse Protection**: Bounded `MAX_SESSIONS` cap (default `100`) with automatic expired-session cleanup and LRU-bounded per-session and per-IP rate limiters returning HTTP `429` with `Retry-After`.

---

## 15. Testing

Run typechecking, unit/integration tests, and production builds from the repository root:

```bash
pnpm typecheck
pnpm test
pnpm build
```

- **Server suite (`apps/server`)**: Uses Vitest with real HTTP integration tests and `@nareshbarua/wiremint/testing`.
- **Web suite (`apps/web`)**: Uses Vitest + `happy-dom` for UI integration, interpolation, and session client tests.

---

## 16. Deployment

Wiremint Playground is designed for single-origin deployment (such as **Render Free**), where the Node.js backend serves both the API and the compiled React bundle (`apps/web/dist`).

### Build & Start Commands

```bash
pnpm install --frozen-lockfile && pnpm build
pnpm start
```

- **Health Check Path**: `/health`

### Environment Variables

#### Frontend (`apps/web`)
- **`VITE_API_BASE_URL`**: API base URL baked into the Vite build. Defaults to `http://127.0.0.1:4000` in development and `""` (same-origin relative paths) in production builds.

#### Backend (`apps/server`)
- **`PORT`**: Listening port (default: `4000`; provided automatically by Render).
- **`HOST`**: Bind address (default: `0.0.0.0` when `NODE_ENV=production`, `127.0.0.1` locally).
- **`WEB_DIST_DIR`**: Optional path override for the built frontend directory (auto-resolves `apps/web/dist`).
- **`ALLOWED_ORIGINS`**: Comma-separated allowed CORS origins (e.g., `https://wiremint-playground.onrender.com`).
- **`ALLOWED_HOSTS`**: Comma-separated allowed `Host` header values (e.g., `wiremint-playground.onrender.com`).
- **`REQUIRE_SESSION`**: Set `REQUIRE_SESSION=true` in production to enforce signed session cookies.
- **`SESSION_SECRET`**: **Required in production (`NODE_ENV=production`)** — minimum 32 characters for HMAC-SHA256 cookie signing.
- **`ENV_ENCRYPTION_KEY`**: **Required in production (`NODE_ENV=production`)** — minimum 32 characters (or 64 hex chars) for AES-256-GCM secret encryption.
- **`SESSION_TTL_MS`**: Idle session expiration in milliseconds (default: `1800000` / 30 minutes).
- **`MAX_SESSIONS`**: Maximum concurrent active hosted sessions (default: `100`).
- **`TRUST_PROXY`**: Set `TRUST_PROXY=true` behind reverse proxies/PaaS (such as Render) so `X-Forwarded-For` is used for IP rate limiting (default: `false`).
- **`SESSION_CREATE_RATE_LIMIT_MAX`** / **`SESSION_CREATE_RATE_LIMIT_WINDOW_MS`**: Session creation limit per IP (default: `20` / `60000` ms).
- **`API_RATE_LIMIT_MAX`** / **`API_RATE_LIMIT_WINDOW_MS`**: `/_server/*` limit per session or local IP (default: `180` / `60000` ms).
- **`MOCK_API_RATE_LIMIT_MAX`** / **`MOCK_API_RATE_LIMIT_WINDOW_MS`**: `/api/*` limit per session or local IP (default: `300` / `60000` ms).
- **`IP_API_RATE_LIMIT_MAX`** / **`IP_API_RATE_LIMIT_WINDOW_MS`**: Aggregate IP ceiling on `/_server/*` (default: `600` / `60000` ms).
- **`IP_MOCK_API_RATE_LIMIT_MAX`** / **`IP_MOCK_API_RATE_LIMIT_WINDOW_MS`**: Aggregate IP ceiling on `/api/*` (default: `1000` / `60000` ms).

Generate production secrets with Node.js:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Run twice—once for `SESSION_SECRET` and once for `ENV_ENCRYPTION_KEY`. Never commit `.env` or `.wiremint-key`, and never put secrets in `VITE_*` variables.

---

## 17. Limitations

- **Ephemeral Public Demo Storage**: The Render Free instance uses ephemeral disk and in-memory state; data is not permanently persisted across container sleeps, restarts, or redeployments.
- **Cold Starts**: Free-tier hosting sleeps after periods of inactivity, causing an initial wake-up delay.
- **Session & Payload Caps**: Hosted deployments enforce `MAX_SESSIONS` (default `100`), idle TTL (`30` minutes), rate limits, and a 64 KB JSON request body limit.

---

## 18. Contributing

1. Check existing documentation in `docs/` (`architecture.md`, `capabilities.md`, `milestones.md`, `m07-architecture-plan.md`).
2. Keep changes scoped to `wiremint-playground` without modifying the upstream `@nareshbarua/wiremint` package.
3. Run `pnpm typecheck`, `pnpm test`, and `pnpm build` before submitting a pull request.
4. Report bugs or feature requests via [GitHub Issues](https://github.com/NareshBaruaIsHere/wiremint-playground/issues) with reproduction steps, Node.js/pnpm versions, and relevant logs.

---

## 19. License

Licensed under the [MIT License](LICENSE). Copyright (c) 2026 Naresh Barua.
