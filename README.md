# Wiremint Playground

An interactive, dark-first developer workbench for [`@nareshbarua/wiremint`](https://www.npmjs.com/package/@nareshbarua/wiremint) (`0.1.0`). Build mock APIs, simulate real network faults, switch API scenarios, inspect live HTTP traffic, and manage request collections and environments from a single local studio.

## What It Does & Who It Is For

Wiremint Playground provides a visual control plane and HTTP workbench on top of the `@nareshbarua/wiremint` TypeScript mocking toolkit. It is built for frontend, full-stack, and QA engineers who want to test edge cases—slow networks, flaky 500s, connection drops, empty states, and custom mock endpoints—without waiting on a live backend.

## Key Features (Implemented)

- **API Workbench & Dark-First UI (M01–M02)**: Request builder (method, URL, query params, headers, JSON body), formatted JSON response viewer, timing/status indicators, and endpoint explorer for built-in routes (`/health`, `/api/health`, `/api/users`, `/api/delayed`).
- **Real Network Simulation (M03)**: Configure live latency, jitter, HTTP failure injection (status code + failure rate), request timeouts, and abrupt TCP connection drops that affect actual HTTP responses.
- **Scenario Studio & Request Inspector (M04)**: Switch globally or per-request (`x-wiremint-scenario` header) across 6 scenarios (`normal`, `empty-state`, `slow-network`, `server-error`, `offline`, `maintenance`), and inspect captured requests/responses with sensitive header redaction.
- **Dynamic Route Builder (M05)**: Create, edit, toggle, and delete custom mock routes (`GET`, `POST`, `PUT`, `PATCH`, `DELETE`) at runtime with parameterized paths, per-route delays, custom headers, and template interpolation (`{{params.*}}`, `{{query.*}}`, `{{requestId}}`, `{{scenario.*}}`), persisted to `data/custom-routes.json`.
- **Collections & Environment Manager (M06)**: Save, organize, search, duplicate, and load requests in collections (`data/collections.json`); manage environments (`Local`, `Development`, `Production`, plus custom environments in `data/environments.json`) with `{{variable}}` interpolation, missing-variable detection, secret masking in UI, and response-to-variable JSON path extraction.
- **Security Foundation & Network Hardening (M07.1)**: Explicit origin allowlisting (no wildcard `*` CORS), `Host` header validation, `Sec-Fetch-Site: cross-site` rejection, 64 KB `Buffer` byte-limit enforcement (`413`), malformed JSON rejection (`400`), HTTP server timeouts, prototype pollution guards, path traversal rejection, reserved system path protection, and sensitive header redaction in custom route templates.

<!--## Screenshots

> Screenshots are not yet included in the repository. Add captures under `docs/images/` before publishing a visual showcase:
>
> - `[Screenshot placeholder: Request Workbench & Network Simulator]`
> - `[Screenshot placeholder: Scenario Studio & Request Inspector]`
> - `[Screenshot placeholder: Dynamic Route Builder]`
> - `[Screenshot placeholder: Collections & Environment Manager]`
-->
## Technology Stack

- **Monorepo**: `pnpm` workspaces (`apps/web`, `apps/server`)
- **Backend**: Node.js (`node:http`), TypeScript, `@nareshbarua/wiremint@0.1.0`, `tsup`, `tsx`
- **Frontend**: React 19, TypeScript, Vite 6, `lucide-react`
- **Testing**: Vitest (`happy-dom` for web, Node HTTP integration + `@nareshbarua/wiremint/testing` for server)

## Prerequisites

- **Node.js**: `>= 20` (verified on Node.js `v26.13.0`)
- **pnpm**: Workspace package manager (verified on `pnpm@12.16.1`)

## Installation & Local Development

1. **Install dependencies** (from the repository root):

   ```bash
   pnpm install
   ```

2. **Start the backend server** (runs on `http://127.0.0.1:4000` by default):

   ```bash
   pnpm --filter @wiremint-playground/server dev
   ```

3. **Start the frontend dev server** (in a separate terminal, runs on `http://localhost:5173`):

   ```bash
   pnpm --filter @wiremint-playground/web dev
   ```

4. Open `http://localhost:5173/` in your browser.

No `.env` file is required for local development.

## Environment & Production Configuration

### Frontend (`apps/web`)
- **`VITE_API_BASE_URL`**: Sets the backend API base URL baked into the Vite bundle at build time (trailing slashes are automatically stripped).
  - **Local default**: `http://127.0.0.1:4000` (used automatically when `VITE_API_BASE_URL` is unset).
  - **Production build example**:
    ```bash
    VITE_API_BASE_URL=https://api.example.com pnpm --filter @wiremint-playground/web build
    ```
  - Never place secrets in `VITE_*` variables, as Vite embeds them into client-side JavaScript.

### Backend (`apps/server`)
- **`PORT`**: Listening port (default: `4000`).
- **`HOST`**: Bind address (default: `127.0.0.1`). Set `HOST=0.0.0.0` when running inside a container/PaaS.
- **`ALLOWED_ORIGINS`**: Optional comma-separated list of additional allowed CORS origins (e.g. your deployed frontend URL).
- **`ALLOWED_HOSTS`**: Optional comma-separated list of additional allowed `Host` header values for production domains.
- **`REQUIRE_SESSION`**: Set `REQUIRE_SESSION=true` in hosted production to require signed session cookies on all `/_server/*` and `/api/*` endpoints.
- **`SESSION_SECRET`**: **Required in production (`NODE_ENV=production`)** — minimum 32 characters used for HMAC-SHA256 session cookie signing. Startup fails if missing or weak in production (in local development, an ephemeral per-process secret is generated if omitted).
- **`ENV_ENCRYPTION_KEY`**: **Required in production (`NODE_ENV=production`)** — minimum 32 characters (or 64 hex chars) used for AES-256-GCM authenticated encryption of `isSecret: true` environment variables at rest. In local development, a gitignored `.wiremint-key` file is auto-generated under `data/` if omitted.
- **`SESSION_TTL_MS`**: Optional idle session expiration in milliseconds (default: `1800000` / 30 minutes).
- **`MAX_SESSIONS`**: Maximum concurrent active hosted sessions (default: `100`). New session creations return HTTP `429` once reached without evicting active sessions.
- **`TRUST_PROXY`**: Set `TRUST_PROXY=true` only when running behind a trusted reverse proxy/PaaS so `X-Forwarded-For` is used for IP rate limiting (default: `false`).
- **`SESSION_CREATE_RATE_LIMIT_MAX`** / **`SESSION_CREATE_RATE_LIMIT_WINDOW_MS`**: Session creation limit per IP (default: `20` requests per `60000` ms).
- **`API_RATE_LIMIT_MAX`** / **`API_RATE_LIMIT_WINDOW_MS`**: Control-plane (`/_server/*`) rate limit per session or local IP (default: `180` requests per `60000` ms).
- **`MOCK_API_RATE_LIMIT_MAX`** / **`MOCK_API_RATE_LIMIT_WINDOW_MS`**: Mock API (`/api/*`) rate limit per session or local IP (default: `300` requests per `60000` ms).
- **`IP_API_RATE_LIMIT_MAX`** / **`IP_API_RATE_LIMIT_WINDOW_MS`**: Aggregate IP-level ceiling on `/_server/*` across all sessions and invalid-cookie requests from the same IP (default: `600` requests per `60000` ms).
- **`IP_MOCK_API_RATE_LIMIT_MAX`** / **`IP_MOCK_API_RATE_LIMIT_WINDOW_MS`**: Aggregate IP-level ceiling on `/api/*` across all sessions from the same IP (default: `1000` requests per `60000` ms). Health endpoints (`/health`, `/_server/health`) are exempt.

Generate strong secrets for production using Node.js:
```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```
Run twice—once for `SESSION_SECRET` and once for `ENV_ENCRYPTION_KEY`. Never commit `.env` or `.wiremint-key`, and never pass either secret in `VITE_*` variables.

### Production Backend Start
```bash
pnpm --filter @wiremint-playground/server build
pnpm --filter @wiremint-playground/server start
```

## Available Scripts

Verified against `package.json`, `apps/server/package.json`, and `apps/web/package.json`:

| Scope | Command | Description |
|---|---|---|
| **Root** | `pnpm test` | Run Vitest suites across `apps/server` and `apps/web` |
| **Root** | `pnpm typecheck` | Run `tsc --noEmit` across all workspace packages |
| **Root** | `pnpm build` | Build both backend (`tsup`) and frontend (`tsc && vite build`) |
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

## Project Structure

```text
wiremint-playground/
├── apps/
│   ├── server/                 # Node.js backend + Wiremint integration
│   │   ├── src/
│   │   │   ├── index.ts        # CLI entrypoint (PORT/HOST)
│   │   │   ├── server.ts       # HTTP server, /_server/* control plane, /api/* forwarding
│   │   │   ├── wiremint.ts     # Wiremint instance, scenarios, custom-route middleware
│   │   │   ├── security.ts     # Origin/Host validation, byte-limited body parser, errors
│   │   │   ├── simulation.ts   # Network simulation validation & UI state mapping
│   │   │   ├── customRoutes.ts # Dynamic route registry + JSON persistence
│   │   │   ├── collections.ts  # Collections registry + Starter Kit seed
│   │   │   └── environments.ts # Environments registry, interpolation, JSON extractor
│   │   └── tests/server.test.ts
│   └── web/                    # React 19 + Vite frontend
│       ├── src/
│       │   ├── App.tsx
│       │   ├── components/     # collections, endpoints, environments, inspector, layout,
│       │   │                   # request, response, routes, scenarios, simulation
│       │   ├── styles/index.css
│       │   ├── types/playground.ts
│       │   └── utils/interpolation.ts
│       └── vite.config.ts
├── data/                       # Runtime JSON persistence (gitignored, auto-seeded)
├── docs/                       # Architecture, capability, audit, and milestone docs
├── scripts/                    # E2E and milestone verification scripts
├── package.json
├── pnpm-workspace.yaml
└── tsconfig.base.json
```

## Current Security Limitations

Wiremint Playground is currently suitable for **local, single-user development** only. Do **not** expose it as a shared public multi-user service until the remaining M07 sub-milestones are implemented:

- **Single Shared State**: One global `WiremintInstance` and shared `data/*.json` files serve all callers (per-session isolation is planned in M07.2).
- **No Control-Plane Authentication**: `/_server/*` endpoints rely on Origin/Host/`Sec-Fetch-Site` checks rather than user or session authentication (planned in M07.3).
- **Plaintext Secrets on Disk & Wire**: Variables marked `isSecret` are masked in the React UI, but stored in plaintext in `data/environments.json` and returned by backend APIs (planned in M07.4).
- **No File-Write Locking**: Atomic `fs.renameSync` writes are not yet serialized with a write queue under heavy concurrency (planned in M07.5).

## Roadmap

### Completed
- **M01**: Foundation & `@nareshbarua/wiremint@0.1.0` SDK integration
- **M02**: Dark-first UI foundation & design system
- **M03**: Real network simulation integration
- **M04**: Scenario Studio & Request Inspector
- **M05**: Dynamic Route Builder & Mock API Studio
- **M06**: Collections & Environment Manager
- **M07.1**: Security Foundation & Network Hardening

### Planned
- **M07.2**: Session architecture & multi-user isolation
- **M07.3**: Control-plane session authentication & route collision hardening
- **M07.4**: Environment secret encryption at rest & API-level masking
- **M07.5**: Concurrency write-queue locking & security regression suite

## Contributing & Issue Reporting

1. Check existing documentation in `docs/` (`architecture.md`, `capabilities.md`, `milestones.md`, `m07-architecture-plan.md`).
2. Keep changes scoped to `wiremint-playground` without modifying the upstream `@nareshbarua/wiremint` package.
3. Run `pnpm typecheck`, `pnpm test`, and `pnpm build` before submitting a pull request.
4. Report bugs or feature requests via GitHub Issues with reproduction steps, Node.js/pnpm versions, and relevant console/server logs.

## License

Licensed under the [MIT License](LICENSE). Copyright (c) 2026 Naresh Barua.
