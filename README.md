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

## Screenshots

> Screenshots are not yet included in the repository. Add captures under `docs/images/` before publishing a visual showcase:
>
> - `[Screenshot placeholder: Request Workbench & Network Simulator]`
> - `[Screenshot placeholder: Scenario Studio & Request Inspector]`
> - `[Screenshot placeholder: Dynamic Route Builder]`
> - `[Screenshot placeholder: Collections & Environment Manager]`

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

No `.env` file is required for local development. Optional backend environment variables supported by `apps/server` include `PORT` (default `4000`), `HOST` (default `127.0.0.1`), `ALLOWED_ORIGINS` (comma-separated), and `ALLOWED_HOSTS` (comma-separated).

## Available Scripts

Verified against `package.json`, `apps/server/package.json`, and `apps/web/package.json`:

| Scope | Command | Description |
|---|---|---|
| **Root** | `pnpm test` | Run Vitest suites across `apps/server` and `apps/web` |
| **Root** | `pnpm typecheck` | Run `tsc --noEmit` across all workspace packages |
| **Root** | `pnpm build` | Build both backend (`tsup`) and frontend (`tsc && vite build`) |
| **Backend** | `pnpm --filter @wiremint-playground/server dev` | Start backend with `tsx watch src/index.ts` |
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
- **Local Default URL**: The frontend currently defaults to `http://127.0.0.1:4000` and does not yet read a production `VITE_*` API base URL environment variable.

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
