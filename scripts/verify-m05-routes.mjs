// Wiremint Playground — M05 Dynamic Route Builder & Mock API Studio Verification
const BASE_URL = process.env.BASE_URL || "http://127.0.0.1:4000";

async function run() {
  console.log(`\n======================================================`);
  console.log(` Wiremint Playground — M05 Real HTTP Verification`);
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

  // 1. Initial Routes Listing
  console.log(`--- Step 1: Query Route Registry ---`);
  const listRes = await fetch(`${BASE_URL}/_server/routes`);
  assert(listRes.status === 200, `GET /_server/routes returned 200 OK`);
  const listData = await listRes.json();
  console.log(`  Initial custom routes count: ${listData.count}`);

  // Clean up any lingering test routes if previously run
  for (const existing of listData.routes) {
    if (existing.path === "/products" || existing.path === "/products/:id") {
      await fetch(`${BASE_URL}/_server/routes/${existing.id}`, { method: "DELETE" });
    }
  }

  // 2. Create Dynamic Custom Route
  console.log(`\n--- Step 2: Create Dynamic Custom Route ---`);
  const createPayload = {
    name: "Products Catalog Endpoint",
    method: "GET",
    path: "/api/products",
    statusCode: 200,
    headers: {
      "Content-Type": "application/json",
      "X-Custom-Catalog": "VerifiedM05",
    },
    body: {
      success: true,
      category: "electronics",
      items: [
        { id: 1, name: "Keyboard", price: 1200 },
        { id: 2, name: "Mouse", price: 650 },
      ],
    },
    delayMs: 25,
    enabled: true,
  };

  const createRes = await fetch(`${BASE_URL}/_server/routes`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(createPayload),
  });
  assert(createRes.status === 201, `POST /_server/routes returned 201 Created`);
  const createData = await createRes.json();
  const routeId = createData.route.id;
  assert(createData.route.name === "Products Catalog Endpoint", `Route name confirmed: ${createData.route.name}`);
  assert(createData.route.path === "/products", `Route path normalized: ${createData.route.path}`);

  // 3. Call Created Custom Route via HTTP
  console.log(`\n--- Step 3: Execute Custom Route via HTTP ---`);
  const execRes = await fetch(`${BASE_URL}/api/products`);
  assert(execRes.status === 200, `GET /api/products returned 200 OK`);
  assert(execRes.headers.get("x-custom-catalog") === "VerifiedM05", `Custom response header returned`);
  const execData = await execRes.json();
  assert(execData.success === true && execData.items.length === 2, `Custom response body matched expected JSON`);

  // 4. Verify Request Inspector recorded the custom route call
  console.log(`\n--- Step 4: Verify Request Inspector Integration ---`);
  const inspectorRes = await fetch(`${BASE_URL}/_server/requests?limit=5`);
  const inspectorData = await inspectorRes.json();
  const matchedInspector = inspectorData.requests.find((r) => r.path === "/products");
  assert(matchedInspector !== undefined, `Custom route execution recorded in Request Inspector`);
  assert(matchedInspector?.statusCode === 200, `Recorded status code is 200`);
  assert(matchedInspector?.outcome === "success", `Recorded outcome is 'success'`);

  // 5. Parameterized Path & Query Matching with Template Interpolation
  console.log(`\n--- Step 5: Parameterized Path & Query Matching ---`);
  const paramCreateRes = await fetch(`${BASE_URL}/_server/routes`, {
    method: "GET", // test endpoint with GET
    path: "/api/products/:id",
    method: "POST", // endpoint creation method
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      name: "Single Product Lookup",
      method: "GET",
      path: "/api/products/:id",
      statusCode: 200,
      headers: { "Content-Type": "application/json" },
      body: {
        success: true,
        productId: "{{params.id}}",
        filterQuery: "{{query.filter}}",
        message: "Details for product {{params.id}}",
      },
      enabled: true,
    }),
  });
  assert(paramCreateRes.status === 201, `Created parameterized route GET /api/products/:id`);
  const paramRouteId = (await paramCreateRes.json()).route.id;

  const paramCallRes = await fetch(`${BASE_URL}/api/products/42?filter=in-stock`);
  assert(paramCallRes.status === 200, `GET /api/products/42 returned 200 OK`);
  const paramCallData = await paramCallRes.json();
  assert(paramCallData.productId === "42", `Parameter ':id' interpolated correctly as '42'`);
  assert(paramCallData.filterQuery === "in-stock", `Query parameter 'filter' interpolated correctly as 'in-stock'`);

  // 6. Dynamic Route Update (without server restart)
  console.log(`\n--- Step 6: Live Route Update Without Restart ---`);
  const updateRes = await fetch(`${BASE_URL}/_server/routes/${routeId}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      statusCode: 202,
      headers: { "X-Updated-At": "LiveUpdateM05" },
      body: { updated: true, newCount: 42 },
    }),
  });
  assert(updateRes.status === 200, `PUT /_server/routes/:id returned 200 OK`);

  const updatedCallRes = await fetch(`${BASE_URL}/api/products`);
  assert(updatedCallRes.status === 202, `Live update immediately returned status 202 Accepted`);
  assert(updatedCallRes.headers.get("x-updated-at") === "LiveUpdateM05", `Updated header returned`);
  const updatedCallData = await updatedCallRes.json();
  assert(updatedCallData.newCount === 42, `Updated response payload returned`);

  // 7. Enable / Disable Toggle
  console.log(`\n--- Step 7: Enable / Disable Toggle ---`);
  const disableRes = await fetch(`${BASE_URL}/_server/routes/${routeId}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ enabled: false }),
  });
  assert(disableRes.status === 200, `PATCH /_server/routes/:id disabled route`);

  const disabledCall = await fetch(`${BASE_URL}/api/products`);
  assert(disabledCall.status === 404, `Disabled route returns 404 Not Found`);

  const enableRes = await fetch(`${BASE_URL}/_server/routes/${routeId}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ enabled: true }),
  });
  assert(enableRes.status === 200, `PATCH /_server/routes/:id re-enabled route`);

  const reenabledCall = await fetch(`${BASE_URL}/api/products`);
  assert(reenabledCall.status === 202, `Re-enabled route returns 202 Accepted`);

  // 8. Delete Custom Routes
  console.log(`\n--- Step 8: Route Deletion ---`);
  const delete1 = await fetch(`${BASE_URL}/_server/routes/${routeId}`, { method: "DELETE" });
  assert(delete1.status === 200, `Deleted route /api/products`);
  const delete2 = await fetch(`${BASE_URL}/_server/routes/${paramRouteId}`, { method: "DELETE" });
  assert(delete2.status === 200, `Deleted route /api/products/:id`);

  const deletedCall = await fetch(`${BASE_URL}/api/products`);
  assert(deletedCall.status === 404, `Deleted route returns 404 Not Found`);

  // 9. Regression check M01-M04
  console.log(`\n--- Step 9: Regression Checks (M01–M04) ---`);
  const healthRes = await fetch(`${BASE_URL}/health`);
  assert(healthRes.status === 200, `Backend health endpoint intact`);
  const mockHealth = await fetch(`${BASE_URL}/api/health`);
  assert(mockHealth.status === 200, `Wiremint mock health intact`);
  const usersRes = await fetch(`${BASE_URL}/api/users`);
  assert(usersRes.status === 200, `Scenario routes intact`);
  const simRes = await fetch(`${BASE_URL}/_server/simulation`);
  assert(simRes.status === 200, `Simulation controls intact`);

  console.log(`\n======================================================`);
  if (allPassed) {
    console.log(` ALL M05 VERIFICATION CHECKS PASSED!`);
  } else {
    console.error(` SOME M05 CHECKS FAILED.`);
    process.exit(1);
  }
  console.log(`======================================================\n`);
}

run().catch((err) => {
  console.error("Verification failed with error:", err);
  process.exit(1);
});
