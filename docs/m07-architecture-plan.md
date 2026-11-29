# Wiremint Playground — M07 Architecture & Security Plan

**Milestone**: M07 — Security & Multi-user Architecture  
**Status**: PLANNING & ARCHITECTURAL SPECIFICATION (Implementation Pending Approval)  
**Author**: Senior Full-Stack Security & System Architect  

---

## 1. Architectural Vision & Dual-Mode Strategy

Wiremint Playground must support two distinct operational environments without code branching or architectural divergence:

```mermaid
graph TD
    subgraph Client ["Client (React 19 App)"]
        UI["Playground Workbench / Studio"]
        ClientAuth["Auth & Session Provider (Cookie / Token)"]
    end

    subgraph Server ["Server (Node.js HTTP Server)"]
        Gateway["Security Gateway & Dispatcher"]
        AuthMiddleware["Authentication & Origin Verification"]
        SessionMgr["Session & Instance Manager (SessionRegistry)"]
        
        subgraph ModeSwitch ["Operational Modes"]
            LocalMode["Mode 1: Local Development\n- Single Developer\n- Auto-Session ('local')\n- Loopback Origin Check\n- Disk Persistence (data/*.json)"]
            HostedMode["Mode 2: Hosted Multi-User Demo\n- Multi-Tenant Isolation\n- Ephemeral Sessions + TTL\n- Encrypted Secrets\n- Session-Scoped Files or DB"]
        end
    end

    subgraph Instances ["Isolated Playground Workspaces"]
        InstanceA["Session A: WiremintInstance A\n- Simulation A\n- Scenarios A\n- Custom Routes A\n- Inspector A\n- Environments A\n- Collections A"]
        InstanceB["Session B: WiremintInstance B\n- Simulation B\n- Scenarios B\n- Custom Routes B\n- Inspector B\n- Environments B\n- Collections B"]
    end

    UI --> Gateway
    Gateway --> AuthMiddleware
    AuthMiddleware --> SessionMgr
    SessionMgr --> Instances
```

### Mode 1 — Local Development (`PLAYGROUND_MODE=local`, default)
- **Target User**: Individual developer running `pnpm dev` on `127.0.0.1`.
- **Frictionless Experience**: No login credentials, no passwords, no forced user registration.
- **Security Protections**:
  - Replaces `Access-Control-Allow-Origin: *` with restricted loopback origins (`http://localhost:5173`, `http://127.0.0.1:5173`, `http://localhost:4000`, `http://127.0.0.1:4000`).
  - Verifies `Sec-Fetch-Site: same-origin | same-site | none` to prevent cross-origin drive-by attacks from untrusted external websites.
  - Automatically binds all operations to a permanent local session (`sessionId = "local"`).
  - Preserves existing file persistence in `data/` (`custom-routes.json`, `collections.json`, `environments.json`).

### Mode 2 — Hosted Multi-user Demo (`PLAYGROUND_MODE=hosted`)
- **Target User**: Public demo site, shared team server, or cloud deployment.
- **Multi-Tenant Isolation**:
  - Every visitor receives a secure, cryptographically random Session ID (`sessionId = crypto.randomUUID()`) via an `HttpOnly`, `SameSite=Lax`, `Secure` cookie (or `X-Playground-Session` header).
  - Complete isolation across simulation, active scenarios, custom routes, environments, collections, and request inspector history.
  - Optional admin authentication token (`PLAYGROUND_ADMIN_KEY`) for global management.
- **Resource Protection & Abuse Defense**:
  - Ephemeral session lifetime with inactivity TTL (e.g. 30 minutes).
  - Rate limiting (e.g. max 120 req/min per IP/session).
  - Automatic memory and disk cleanup upon session expiration.
  - At-rest AES-256-GCM encryption for environment secrets.

---

## 2. Component Hierarchy & Responsibilities

```mermaid
classDiagram
    class ServerApp {
        +Server server
        +SessionRegistry sessionRegistry
        +start(port, host)
        +stop()
    }

    class SessionRegistry {
        -Map~string, PlaygroundSession~ sessions
        -number idleTimeoutMs
        +getOrCreateSession(sessionId) PlaygroundSession
        +getSession(sessionId) PlaygroundSession
        +cleanupExpiredSessions() void
    }

    class PlaygroundSession {
        +string sessionId
        +number lastAccessedAt
        +WiremintInstance wiremint
        +CustomRouteRegistry customRoutes
        +CollectionRegistry collections
        +EnvironmentRegistry environments
        +touch() void
        +destroy() void
    }

    class SecurityGateway {
        +verifyOrigin(req, res) boolean
        +authenticateSession(req, res) string
        +rateLimit(req, res) boolean
        +dispatch(req, res) Promise
    }

    ServerApp --> SessionRegistry
    SessionRegistry --> PlaygroundSession
    ServerApp --> SecurityGateway
```

### 1. Security Gateway (`apps/server/src/security/gateway.ts`)
- **Origin Guard**: Inspects `Origin`, `Referer`, and `Sec-Fetch-Site`. Rejects unauthorized cross-origin callers.
- **Rate Limiter**: Token-bucket / sliding-window in-memory limiter keyed by IP + Session.
- **Body Guard**: Replaces raw character counting with binary buffer byte counting, enforcing strict 64KB limits and JSON syntax validation.
- **Server Timeout Enforcer**: Sets `requestTimeout = 30000ms` and `keepAliveTimeout = 5000ms`.

### 2. Session Registry (`apps/server/src/security/sessionRegistry.ts`)
- Manages the lifecycle of `PlaygroundSession` objects.
- Each `PlaygroundSession` encapsulates:
  1. `WiremintInstance`: Created via `createPlaygroundWiremint(customRoutes)`. Owns private simulation engine, scenario store, and `RequestInspector`.
  2. `CustomRouteRegistry`: Session-isolated dynamic endpoints.
  3. `CollectionRegistry`: Session-isolated collections and saved requests.
  4. `EnvironmentRegistry`: Session-isolated environments and variables.
- Runs a background cleanup timer every 5 minutes to sweep sessions whose `lastAccessedAt` exceeds `SESSION_TTL` (default: 30 minutes in hosted mode, indefinite in local mode).

### 3. Secret Cipher Engine (`apps/server/src/security/cipher.ts`)
- Symmetric AES-256-GCM encryption for secrets at rest.
- Generates or reads a 32-byte master key from `PLAYGROUND_MASTER_KEY` (or an auto-generated file `.playground-key` in local mode).
- Transparently encrypts/decrypts `value` for variables with `isSecret: true` before disk write and on disk read.
- Masks secret values (`••••••••`) on general API serialization.

---

## 3. End-to-End Request & Session Lifecycle

### Request Flow Diagram

```mermaid
sequenceDiagram
    autonumber
    actor User as User / Browser
    participant Gateway as Security Gateway
    participant SessionMgr as Session Registry
    participant Session as Playground Session
    participant Wiremint as Wiremint Instance

    User->>Gateway: HTTP Request (Method, Path, Headers)
    Gateway->>Gateway: 1. Validate Origin & CORS
    Gateway->>Gateway: 2. Enforce Rate Limiting & Byte Limit
    Gateway->>SessionMgr: 3. Resolve Session (Cookie / Header / 'local')
    SessionMgr-->>Gateway: Return PlaygroundSession
    Gateway->>Session: 4. Route Dispatch
    
    alt Control-Plane Endpoint (/_server/*)
        Session->>Session: Execute Session Registry Action (CRUD, Simulation, Env)
        Session-->>User: 200/201 JSON Response (Secrets Masked)
    else Mock API Endpoint (/api/*)
        Session->>Wiremint: wiremint.handleRequest(req, res)
        Wiremint->>Wiremint: Execute Custom Routes Middleware
        Wiremint->>Wiremint: Execute Scenario & Static Handlers
        Wiremint->>Wiremint: Capture in Session RequestInspector
        Wiremint-->>User: Mock HTTP Response
    end
```

### Session Lifecycle
1. **Creation**: When a user connects without a session cookie, the Security Gateway issues a signed cryptographically random token (`pg_sess_<uuid>`).
2. **Hydration**:
   - In **Local Mode**: Uses default shared data directory `data/`.
   - In **Hosted Mode**: Initializes an isolated ephemeral workspace under `data/sessions/<sessionId>/` seeded with the Starter Kit and default environments.
3. **Execution**: All `/_server/*` and `/api/*` operations target that session's private registries.
4. **Eviction**: If inactive for > 30 minutes in hosted mode:
   - Wiremint instance and memory buffers are dereferenced.
   - Temporary session folder `data/sessions/<sessionId>/` is purged.

---

## 4. Multi-User Isolation Strategy Matrix

| Domain | Isolation Mechanism | Implementation Detail |
|---|---|---|
| **Simulation Settings** | Per-Session Wiremint Instance | Each session runs its own `WiremintInstance`. Calling `app.setSimulation()` affects only requests dispatched to that session. |
| **Active Scenarios** | Per-Session Wiremint Instance | Calling `app.setScenario()` mutates only the caller's session instance. Requests carrying `x-wiremint-scenario` resolve locally. |
| **Custom Routes** | Per-Session `CustomRouteRegistry` | Routes registered in Session A are invisible to Session B. No route namespace collisions. |
| **Request History** | Per-Session `RequestInspector` | User A's inspector only captures User A's traffic. No cross-user eavesdropping. |
| **Collections** | Per-Session `CollectionRegistry` | Saved requests and collections are strictly partitioned. |
| **Environments & Secrets** | Per-Session `EnvironmentRegistry` | Variables and tokens belong solely to the active session. |

---

## 5. Secret Management & Data Protection

### Threat Model
- Environment variables often contain actual development API keys (e.g. OpenAI keys, Stripe test keys, private bearer tokens).
- Plaintext JSON files on disk are vulnerable to filesystem leaks, repo check-ins, or multi-tenant host snooping.
- Full unmasked transmission across the wire exposes tokens to browser extensions and console loggers.

### Architectural Solution
1. **At-Rest Encryption**:
   - Variables with `isSecret: true` are stored on disk with ciphertext format: `enc:v1:<iv_hex>:<auth_tag_hex>:<ciphertext_hex>`.
   - Key derivation: HKDF or AES-256-GCM master key derived from environment variable `PLAYGROUND_MASTER_KEY` (or generated local keyfile `.wiremint-key`).
2. **In-Transit Masking**:
   - `GET /_server/environments` returns `value: "••••••••"` and `isSecret: true` for secret entries.
   - Frontend inputs display masked characters.
   - When a user submits an update, if `value` equals `"••••••••"`, the backend retains the existing secret without overwriting it with asterisks.
3. **Safe Interpolation Boundary**:
   - Secret variables are only decrypted in-memory at the point of request dispatch.
   - `interpContext.headers` in custom route dispatcher explicitly redacts `authorization`, `cookie`, `x-api-key`, and `token` so custom routes cannot reflect credentials into response bodies.

---

## 6. Persistence & Concurrency Strategy

```mermaid
flowchart TD
    ReqA[Request A Write] --> Lock{Registry Mutex Lock}
    ReqB[Request B Write] --> Lock
    
    Lock -->|Acquired by A| WriteA[Serialize to session temp file]
    WriteA --> RenameA[fs.renameSync temp to target.json]
    RenameA --> UnlockA[Release Lock]
    
    UnlockA -->|Acquired by B| WriteB[Serialize to session temp file]
    WriteB --> RenameB[fs.renameSync temp to target.json]
    RenameB --> UnlockB[Release Lock]
```

### Mutex-Protected Writes
- Each registry (`CustomRouteRegistry`, `CollectionRegistry`, `EnvironmentRegistry`) incorporates an in-memory sequential promise chain:
  ```ts
  private writeQueue: Promise<void> = Promise.resolve();
  
  protected async enqueueSave(saveFn: () => void): Promise<void> {
    this.writeQueue = this.writeQueue.then(async () => {
      saveFn();
    }).catch(err => console.error("Persistence error:", err));
    return this.writeQueue;
  }
  ```
- Prevents concurrent `fs.renameSync` race conditions and lost update anomalies.
- Guarantees sequential write consistency across rapid asynchronous operations.

---

## 7. Wiremint SDK Boundaries & Workarounds

| Feature | Wiremint SDK Capability (`@nareshbarua/wiremint@0.1.0`) | Architectural Solution in Playground |
|---|---|---|
| **Multi-Tenancy** | **Not supported natively** (singleton design). | **Session Instance Factory**: The Playground instantiates multiple lightweight `WiremintInstance` objects keyed by `sessionId`. |
| **Route Removal / Replacement** | **Not supported** (`Router.register` throws `RouteError`). | **Dynamic Dispatcher Middleware**: Handled in application-level middleware querying `CustomRouteRegistry`. Static SDK router is untouched. |
| **Session-Level Inspector Filtering** | `app.inspect()` is instance-wide. | Because each session has its own `WiremintInstance`, its inspector is naturally isolated. |
| **CORS Wildcard Insecurity** | SDK does not emit CORS or restrict origins. | Playground Security Gateway owns the outer HTTP server and enforces strict origin checks. |
| **Secret Masking / Encryption** | SDK treats all variables and headers as plain strings. | Playground `EnvironmentRegistry` and `cipher.ts` encapsulate encryption and masking before SDK interaction. |

---

## 8. Milestone M07 Breakdown & Implementation Sequence

We propose executing Milestone M07 across five focused, testable sub-phases:

```mermaid
flowchart LR
    M7_1["M07.1: Security Foundation\n- CORS restriction\n- Sec-Fetch-Site check\n- Payload byte limits\n- Server timeouts"]
    M7_2["M07.2: Session & Isolation\n- SessionRegistry\n- Multi-Instance Factory\n- Dual-mode support\n- Session routing"]
    M7_3["M07.3: Control-Plane Guard\n- Session authentication\n- Route collision prevention\n- Reserved path safety"]
    M7_4["M07.4: Secrets & Encryption\n- AES-256-GCM at rest\n- Wire masking (••••••••)\n- Header reflection fix"]
    M7_5["M07.5: Testing & Hardening\n- Penetration test suite\n- Concurrency race tests\n- Drive-by CSRF tests"]

    M7_1 --> M7_2 --> M7_3 --> M7_4 --> M7_5
```

### Sub-Milestone Details

#### M07.1: Security Foundation & Network Hardening (COMPLETED)
- **Status**: **Completed & Verified**
- Replaced `Access-Control-Allow-Origin: *` with dynamic origin allowlist validation (`isOriginAllowed`).
- Added rejection of untrusted external origins (403 Forbidden).
- Implemented `Host` header validation (`isHostAllowed`) to protect against DNS rebinding (400 Bad Request).
- Implemented `Sec-Fetch-Site` verification on control-plane endpoints (rejecting `cross-site` with 403 Forbidden).
- Updated `readJsonBody()` to collect Buffer chunks and enforce strict byte limits (HTTP 413 Payload Too Large on overflow).
- Replaced unhandled JSON parse exceptions with HTTP 400 InvalidJson.
- Added path traversal token sanitization (`.` and `..`) in `normalizeRoutePath()` with descriptive error.
- Enforced reserved endpoint protection (`/health`, `/users`, `/delayed`) in `CustomRouteRegistry`.
- Bounded custom route delays to [0, 10,000ms] and rejected invalid delays.
- Redacted sensitive headers (`Authorization`, `Cookie`, `x-api-key`, etc.) from custom route template interpolation.
- Added prototype pollution protection (`__proto__`, `constructor`, `prototype`) in `extractJsonValue()` and environment interpolation.
- Configured HTTP server timeouts: `requestTimeout` (60s), `headersTimeout` (65s), and `keepAliveTimeout` (5s).
- Verified with 13 automated security regression tests; all 72 test cases in the workspace passing.

#### M07.2: Session Architecture & Multi-User Isolation
- Create `PlaygroundSession` and `SessionRegistry`.
- Refactor `createPlaygroundServer()` to route requests through the active session.
- Add `PLAYGROUND_MODE=local | hosted` environment toggle.
- In local mode: automatically map requests to the default persistent local session.
- In hosted mode: generate and validate `pg_sess` session cookies/headers.
- Add background timer for idle session eviction and cleanup.

#### M07.3: Protected Control Plane & Route Safety
- Require valid session context for all `/_server/*` endpoints.
- Enforce `RESERVED_STATIC_PATHS` check in `CustomRouteRegistry.create()` to prevent overriding `/health`, `/users`, `/delayed`.
- Enforce upper bound on `delayMs` (max 10,000ms) to prevent event loop starvation.
- Separate session workspaces in persistence directory (`data/sessions/<sessionId>/` for hosted mode).

#### M07.4: Secret Protection & Data Masking
- Implement `SecretCipher` using Node.js `node:crypto` (AES-256-GCM).
- Encrypt `isSecret: true` variables before saving to JSON.
- Mask secret values (`••••••••`) in `GET /_server/environments` responses.
- Update `EnvironmentManagerModal` to preserve unedited masked secrets.
- Redact `Authorization`, `Cookie`, `x-api-key`, and `token` headers from custom route interpolation context.

#### M07.5: Concurrency, Regression & Security Testing
- Implement write-queue mutex in registries to eliminate file write race conditions.
- Write automated security test suite:
  - Cross-origin unauthorized control plane rejection.
  - Multi-session simulation isolation (User A's 503 outage does not impact User B).
  - Session-isolated custom routes and request inspection.
  - Secret masking and encryption-at-rest verification.
  - Concurrency stress tests with simultaneous writes.
- Verify 100% backward compatibility with M01–M06 functionality.

---

## 9. Migration & Backward Compatibility Strategy

1. **Zero-Breaking-Change Local Mode**:
   - For existing local developers, nothing changes in their daily workflow: `pnpm dev` will continue to run without login prompts or credentials.
   - Existing `data/custom-routes.json`, `data/collections.json`, and `data/environments.json` will be preserved and loaded automatically into the `"local"` session.
2. **Upward Migration for Secrets**:
   - When loading `environments.json`, if an `isSecret: true` variable is currently unencrypted plaintext, `SecretCipher` will automatically encrypt it on the next save cycle.
3. **Frontend Compatibility**:
   - The React frontend will automatically pass the active session ID via standard credentialed fetch (`credentials: "same-origin"` or `include`), requiring no structural redesign of the UI shell.

---
