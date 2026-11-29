// Wiremint Playground — M04 Scenario Studio & Request Inspector Verification Script
const BASE_URL = process.env.BASE_URL || "http://127.0.0.1:4000";

async function run() {
  console.log(`\n======================================================`);
  console.log(` Wiremint Playground — M04 Real HTTP Verification`);
  console.log(` Target Server: ${BASE_URL}`);
  console.log(`======================================================\n`);

  let allPassed = true;

  function assert(condition, message) {
    if (condition) {
      console.log(`  [PASS] ${message}`);
    } else {
      console.error(`  [FAIL] ${message}`);
      allPassed = false;
    }
  }

  // 1. Backend Connectivity & Scenarios List
  console.log(`--- Step 1: Scenario Metadata & List ---`);
  const scenariosRes = await fetch(`${BASE_URL}/_server/scenarios`);
  assert(scenariosRes.status === 200, `GET /_server/scenarios returned 200 OK`);
  const scenariosData = await scenariosRes.json();
  const registeredIds = scenariosData.scenarios.map((s) => s.id);
  console.log(`  Registered Scenarios: ${registeredIds.join(", ")}`);
  assert(registeredIds.includes("normal"), `Scenario 'normal' registered`);
  assert(registeredIds.includes("empty-state"), `Scenario 'empty-state' registered`);
  assert(registeredIds.includes("slow-network"), `Scenario 'slow-network' registered`);
  assert(registeredIds.includes("server-error"), `Scenario 'server-error' registered`);
  assert(registeredIds.includes("offline"), `Scenario 'offline' registered`);
  assert(registeredIds.includes("maintenance"), `Scenario 'maintenance' registered`);

  // 2. Scenario Switching & Observable Response Verification
  console.log(`\n--- Step 2: Live Scenario Switching & Response Verification ---`);

  // 2a. Switch to 'normal'
  const setNormal = await fetch(`${BASE_URL}/_server/scenarios/active`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ scenarioId: "normal" }),
  });
  assert(setNormal.status === 200, `Switched scenario to 'normal'`);
  const normalUsers = await (await fetch(`${BASE_URL}/api/users`)).json();
  assert(normalUsers.total === 3 && normalUsers.users.length === 3, `Normal scenario returns full list (3 users)`);

  // 2b. Switch to 'empty-state'
  const setEmpty = await fetch(`${BASE_URL}/_server/scenarios/active`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ scenarioId: "empty-state" }),
  });
  assert(setEmpty.status === 200, `Switched scenario to 'empty-state'`);
  const emptyUsers = await (await fetch(`${BASE_URL}/api/users`)).json();
  assert(emptyUsers.total === 0 && emptyUsers.users.length === 0, `Empty-state scenario returns zero items (total: 0)`);

  // 2c. Switch to 'slow-network'
  const setSlow = await fetch(`${BASE_URL}/_server/scenarios/active`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ scenarioId: "slow-network" }),
  });
  assert(setSlow.status === 200, `Switched scenario to 'slow-network'`);
  const slowStart = Date.now();
  const slowUsersRes = await fetch(`${BASE_URL}/api/users`);
  const slowDuration = Date.now() - slowStart;
  assert(slowUsersRes.status === 200, `Slow-network scenario returns 200 OK`);
  assert(slowDuration >= 1000, `Slow-network scenario delayed response (~${slowDuration}ms >= 1000ms)`);

  // 2d. Switch to 'server-error'
  const setError = await fetch(`${BASE_URL}/_server/scenarios/active`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ scenarioId: "server-error" }),
  });
  assert(setError.status === 200, `Switched scenario to 'server-error'`);
  const errorRes = await fetch(`${BASE_URL}/api/users`);
  assert(errorRes.status === 500, `Server-error scenario returns HTTP 500`);
  const errorPayload = await errorRes.json();
  assert(errorPayload.scenario === "server-error", `Server-error payload confirms scenario`);

  // 2e. Switch to 'offline'
  const setOffline = await fetch(`${BASE_URL}/_server/scenarios/active`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ scenarioId: "offline" }),
  });
  assert(setOffline.status === 200, `Switched scenario to 'offline'`);
  const offlineRes = await fetch(`${BASE_URL}/api/users`);
  assert(offlineRes.status === 503, `Offline scenario returns HTTP 503 outage`);

  // 2f. Switch to 'maintenance'
  const setMaint = await fetch(`${BASE_URL}/_server/scenarios/active`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ scenarioId: "maintenance" }),
  });
  assert(setMaint.status === 200, `Switched scenario to 'maintenance'`);
  const maintRes = await fetch(`${BASE_URL}/api/users`);
  assert(maintRes.status === 503, `Maintenance scenario returns HTTP 503`);
  assert(maintRes.headers.get("retry-after") === "300", `Maintenance scenario sets Retry-After: 300 header`);

  // 3. Request-Scoped Header Override
  console.log(`\n--- Step 3: Request-Scoped Header Override (x-wiremint-scenario) ---`);
  // Reset scenario to default first
  await fetch(`${BASE_URL}/_server/scenarios/reset`, { method: "POST" });
  const baselineUsers = await (await fetch(`${BASE_URL}/api/users`)).json();
  assert(baselineUsers.total === 3, `Reset restored default scenario (total: 3)`);

  const overriddenUsers = await (
    await fetch(`${BASE_URL}/api/users`, {
      headers: { "x-wiremint-scenario": "empty-state" },
    })
  ).json();
  assert(overriddenUsers.total === 0, `Header 'x-wiremint-scenario: empty-state' safely overrode response to empty state`);

  const unadornedFollowup = await (await fetch(`${BASE_URL}/api/users`)).json();
  assert(unadornedFollowup.total === 3, `Global state remained unmodified (total: 3 on normal request)`);

  // 4. Request Inspector & History
  console.log(`\n--- Step 4: Request Inspector & Sensitive Data Redaction ---`);
  // Clear inspector records first
  const clearRes = await fetch(`${BASE_URL}/_server/requests`, { method: "DELETE" });
  assert(clearRes.status === 200, `DELETE /_server/requests cleared history`);

  // Dispatch a test POST request with sensitive credentials
  const postRes = await fetch(`${BASE_URL}/api/users`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: "Bearer super-secret-jwt-token-xyz",
      Cookie: "session_token=secret_session_data_123",
      "X-API-Key": "my-vault-secret-api-key",
      "X-Safe-Trace-ID": "trace-uuid-abcdef",
    },
    body: JSON.stringify({ name: "Grace Hopper", role: "compiler-inventor" }),
  });
  assert(postRes.status === 201, `POST /api/users succeeded with status 201 Created`);

  // Query Inspector History
  const historyRes = await fetch(`${BASE_URL}/_server/requests`);
  assert(historyRes.status === 200, `GET /_server/requests returned 200 OK`);
  const historyData = await historyRes.json();
  assert(historyData.count >= 1, `History contains recorded request (count: ${historyData.count})`);

  const record = historyData.requests[0];
  assert(record.method === "POST", `Recorded method is POST`);
  assert(record.path === "/users", `Recorded path is /users`);
  assert(record.statusCode === 201, `Recorded statusCode is 201`);
  assert(record.outcome === "success", `Recorded outcome is 'success'`);

  // Redaction checks
  const headers = record.request.headers;
  assert(headers.authorization === "[REDACTED]", `Authorization header is [REDACTED]`);
  assert(headers.cookie === "[REDACTED]", `Cookie header is [REDACTED]`);
  assert(headers["x-api-key"] === "[REDACTED]", `X-API-Key header is [REDACTED]`);
  assert(headers["x-safe-trace-id"] === "trace-uuid-abcdef", `Non-sensitive header is preserved`);

  // Specific Request Detail
  const detailRes = await fetch(`${BASE_URL}/_server/requests/${record.id}`);
  assert(detailRes.status === 200, `GET /_server/requests/:id fetched record details`);
  const detailData = await detailRes.json();
  assert(detailData.request.id === record.id, `Detail record matches request ID`);

  // Stats
  const statsRes = await fetch(`${BASE_URL}/_server/requests/stats`);
  assert(statsRes.status === 200, `GET /_server/requests/stats returned 200 OK`);
  const statsData = await statsRes.json();
  assert(statsData.stats.totalRequests >= 1, `Stats aggregate totalRequests >= 1`);

  console.log(`\n======================================================`);
  if (allPassed) {
    console.log(` ALL M04 VERIFICATION CHECKS PASSED!`);
  } else {
    console.error(` SOME M04 CHECKS FAILED.`);
    process.exit(1);
  }
  console.log(`======================================================\n`);
}

run().catch((err) => {
  console.error("Verification failed with error:", err);
  process.exit(1);
});
