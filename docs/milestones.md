# Wiremint Playground — Milestone Completion & Roadmap

## Milestone Status Overview

| Milestone | Title | Status | Tests | Completion Date |
|---|---|---|---|---|
| **M01** | Foundation & Capability Audit | **APPROVED** | 4 / 4 | 2026-11-19 |
| **M02** | UI Foundation & Design System | **APPROVED** | Verified | 2026-11-19 |
| **M03** | Real Network Simulation Integration | **APPROVED** | 6 / 6 | 2026-11-19 |
| **M04** | Scenario Studio & Request Inspector | **APPROVED** | 22 / 22 | 2026-11-19 |
| **M05** | Dynamic Route Builder & Mock API Studio | **APPROVED** | 35 / 35 | 2026-11-19 |
| **M06** | Collections & Environment Manager | **APPROVED / COMPLETED** | **59 / 59** | 2026-11-20 |
| **M07** | Security & Multi-user Architecture | *NEXT* | — | Planned |

---

## Milestone 06 — Collections & Environment Manager Audit Report

### 1. Milestone Scope Verification

| Feature Scope | Status | Verification Evidence |
|---|---|---|
| **Collections CRUD** | **Completed** | Full lifecycle verified: `GET /_server/collections`, `POST /_server/collections`, `GET /_server/collections/:id`, `PUT /_server/collections/:id`, `DELETE /_server/collections/:id`. Tested via automated test suite and live HTTP execution. |
| **Saved Request CRUD** | **Completed** | Full lifecycle verified: Add request, edit request parameters/headers/body, duplicate request, and delete request via `/_server/collections/:id/requests/*`. |
| **Save Requests from Workbench** | **Completed** | `SaveRequestModal` allows saving current request parameters, headers, method, URL, and body directly to existing or newly created collections. |
| **Load Requests into Workbench** | **Completed** | "Open in Builder" and "Run" actions in `CollectionsView` load saved requests directly into RequestBuilder state. |
| **Search & Duplicate Requests** | **Completed** | Live search filters collections and requests in real-time; duplication clones request configs with a `(Copy)` suffix. |
| **Starter Kit Preservation** | **Completed** | Default `Wiremint Starter Kit` collection seeded on startup with 5 verified requests: Mock Health Check, List Users (Scenario Aware), Create User, Delayed Execution, and Health Probe. Verified intact across all CRUD tests. |
| **Environment CRUD** | **Completed** | Full lifecycle verified: `GET /_server/environments`, `POST /_server/environments`, `GET /_server/environments/:id`, `PUT /_server/environments/:id`, `DELETE /_server/environments/:id`, `POST /_server/environments/:id/duplicate`. |
| **Variable Scoping & Masking** | **Completed** | `key`, `value`, `enabled`, and `isSecret` supported per variable. Masked with `••••••••` in UI and revealed via unlock button. |
| **Safe Variable Interpolation** | **Completed** | `{{variableName}}` resolved in URL, query parameters, headers, and body. Unmatched variables preserved and reported as missing without using `eval()`. |
| **Missing-Variable Detection** | **Completed** | Real-time preview banner alerts user when referenced variables (e.g. `{{nonExistent}}`) are undefined or disabled in the active environment. |
| **Response-to-Variable Extraction** | **Completed** | `ExtractVariableModal` traverses response JSON using dot/bracket notation (`users[0].id`, `data.token`) and saves to active environment via `POST /_server/environments/extract-variable`. |
| **Local JSON Persistence** | **Completed** | Atomic file writes (`.tmp` + `fs.renameSync`) to `data/collections.json` and `data/environments.json`. Restored on backend startup. |

---

### 2. Environment Manager Fix Audit

During M06 manual verification, an issue was identified where clicking `Save Changes` appeared to do nothing and variables lacked persistent IDs.

- **Root Causes**:
  1. `handleSaveCurrentEnv` called `.startsWith("tmp_")` on `v.id` outside a `try/catch` block. When `v.id` was undefined, an uncaught `TypeError` halted execution before network calls or UI feedback could run.
  2. The backend `EnvironmentRegistry` did not generate IDs for variables provided during creation or update.
  3. Clicking `+ New Environment` immediately issued an HTTP POST with dummy data (`https://api.example.com`), rather than opening an editable in-memory draft.
- **Resolution**:
  - Rewrote `EnvironmentManagerModal.tsx` with draft-first architecture (`isCreatingNew`). Clicking `+ New Environment` opens a clean draft without prematurely saving dummy data.
  - Variable ID stripping now safely checks `v.id && !v.id.startsWith("tmp_")` inside a guarded `try/catch`.
  - Added `normalizeVariables()` to backend `EnvironmentRegistry`, ensuring all variables receive stable IDs (`var_<timestamp>_<random>_<index>`) on load, creation, and update.
  - Added clear success and error banners with green checkmark / alert indicators and loader spinner on save.
  - Verified persistence: changes survive modal close/reopen and backend process restarts.

---

### 3. End-to-End Workflow Verification Evidence

#### A. Variable Interpolation
- **Active Environment**: `Staging` (`baseUrl = http://127.0.0.1:4000`, `appRole = admin`)
- **Input URL**: `{{baseUrl}}/api/users?role={{appRole}}&extra={{nonExistent}}`
- **Resolved URL**: `http://127.0.0.1:4000/api/users?role=admin&extra={{nonExistent}}`
- **Applied Variables**: `["baseUrl", "appRole"]`
- **Missing Variables**: `["nonExistent"]` (flagged in banner: `Missing: {{nonExistent}}`)
- **Verified in**: Backend API (`POST /_server/environments/interpolate`), UI RequestBuilder, and automated test suite.

#### B. Response Extraction & Request Chaining
- **Executed**: `GET {{baseUrl}}/api/users` -> returned 200 OK with `users: [{ id: "usr_1", name: "Alice Developer", role: "developer" }, ...]`.
- **Extraction**: Opened `ExtractVariableModal`, entered JSON path `users[0].id` and target variable name `firstUserId`.
- **Live Preview**: Resolved `usr_1` client-side.
- **Persistence**: Saved via `POST /_server/environments/extract-variable`.
- **Active Environment**: `variablesMap.firstUserId` verified as `"usr_1"`. Verified persistent on reload.

#### C. Collections & Starter Kit
- **Starter Kit**: Verified 5 original requests remain intact in `data/collections.json`.
- **CRUD Cycle**: Created `E2E Test Collection`, renamed to `E2E Renamed Collection`, added `Get All Users Request`, duplicated request, deleted duplicate, and deleted collection. All operations succeeded with 200/201 HTTP responses.

---

### 4. Regression & Quality Verification

- **Workspace Test Suite**:
  - `apps/server`: **44 / 44 passed**
  - `apps/web`: **15 / 15 passed**
  - **Total**: **59 / 59 passed** (0 failing, 0 skipped)
- **Production Compilation**:
  - `apps/server`: Built clean with `tsup` (dist/index.js 81.68 KB, dist/index.d.ts 6.57 KB).
  - `apps/web`: Built clean with `vite v6.4.6` in 2.55s (0 TypeScript errors).
- **Console & Network Logs**: Zero unhandled exceptions, zero broken layout elements, zero data corruption.
- **Package Integrity**: Original `@nareshbarua/wiremint` package (version `0.1.0`) was NOT modified.

---

### 5. Known Limitations & Security Considerations

1. **In-Process Single-Tenant Storage**:
   - Collections and environments are currently persisted to single JSON files (`data/collections.json` and `data/environments.json`) on the host filesystem.
   - All browser sessions share this local storage. Multi-user tenant isolation is scheduled for Milestone 07.
2. **Secret Masking Scope**:
   - Variables marked `isSecret: true` are masked with `••••••••` in the UI and masked in client previews. However, the client process sends the plain string to the local backend during interpolation. End-to-end secret encryption at rest is recommended for production cloud deployments.
3. **No Dynamic Wiremint SDK Mutations**:
   - Wiremint's Router remains immutable as identified in M01/M05 audits. All dynamic behaviors (custom routes, collection runs, variable interpolation) are orchestrated cleanly in the Playground wrapper layer without violating SDK boundaries.

---

### 6. Milestone Conclusion

**Milestone M06 is formally APPROVED and COMPLETED.**

All 11 planned scope items, bug fixes, automated tests, and regression checks have passed completely. The project is ready to proceed to **Milestone M07: Security & Multi-user Architecture**.
