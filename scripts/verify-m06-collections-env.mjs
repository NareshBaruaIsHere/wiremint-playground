/**
 * Verification script for M06: Collections & Environment Manager
 * Validates real HTTP behavior of all M06 endpoints against running backend.
 */

const BASE_URL = process.env.BASE_URL || "http://127.0.0.1:4000";

async function run() {
  console.log(`\n======================================================`);
  console.log(` Wiremint Playground — M06 Collections & Env Verification`);
  console.log(` Target Server: ${BASE_URL}`);
  console.log(`======================================================\n`);

  let passed = 0;
  let total = 0;

  function assert(condition, message) {
    total++;
    if (condition) {
      console.log(`  [PASS] ${message}`);
      passed++;
    } else {
      console.error(`  [FAIL] ${message}`);
      process.exitCode = 1;
    }
  }

  try {
    // 1. Health check
    const healthRes = await fetch(`${BASE_URL}/health`);
    assert(healthRes.status === 200, "Backend /health responds with HTTP 200");

    // 2. Collections: List & Starter Seed
    console.log(`\n--- Step 1: Collections Listing & Starter Seed ---`);
    const colListRes = await fetch(`${BASE_URL}/_server/collections`);
    assert(colListRes.status === 200, "GET /_server/collections responds with HTTP 200");
    const colListData = await colListRes.json();
    assert(Array.isArray(colListData.collections), "Response contains 'collections' array");
    assert(colListData.collections.length >= 1, `Found ${colListData.collections.length} collection(s)`);

    const starterKit = colListData.collections.find((c) => c.name.includes("Starter Kit"));
    assert(Boolean(starterKit), "Starter Kit collection is present");
    if (starterKit) {
      assert(starterKit.requests.length >= 3, `Starter Kit has ${starterKit.requests.length} saved requests`);
    }

    // 3. Collection CRUD
    console.log(`\n--- Step 2: Collection CRUD Operations ---`);
    const createColRes = await fetch(`${BASE_URL}/_server/collections`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "E2E Test Collection",
        description: "Created by verify-m06 script",
      }),
    });
    assert(createColRes.status === 201, "POST /_server/collections creates new collection (HTTP 201)");
    const createdCol = (await createColRes.json()).collection;
    assert(createdCol.name === "E2E Test Collection", "Collection name matches input");

    // Update collection
    const updateColRes = await fetch(`${BASE_URL}/_server/collections/${createdCol.id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "E2E Test Collection (Renamed)",
        description: "Updated description",
      }),
    });
    assert(updateColRes.status === 200, "PUT /_server/collections/:id updates metadata (HTTP 200)");

    // 4. Saved Requests CRUD
    console.log(`\n--- Step 3: Saved Requests in Collection ---`);
    const addReqRes = await fetch(`${BASE_URL}/_server/collections/${createdCol.id}/requests`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "Fetch Profile",
        description: "Uses environment variable {{baseUrl}} and {{authToken}}",
        method: "GET",
        url: "{{baseUrl}}/api/users?token={{authToken}}",
        headers: [{ key: "Authorization", value: "Bearer {{authToken}}", enabled: true }],
      }),
    });
    assert(addReqRes.status === 201, "POST /_server/collections/:id/requests creates saved request (HTTP 201)");
    const createdReq = (await addReqRes.json()).request;
    assert(createdReq.name === "Fetch Profile", "Saved request name matches");
    assert(createdReq.url.includes("{{baseUrl}}"), "Template placeholder {{baseUrl}} preserved");

    // Duplicate request
    const dupReqRes = await fetch(`${BASE_URL}/_server/collections/${createdCol.id}/requests/${createdReq.id}/duplicate`, {
      method: "POST",
    });
    assert(dupReqRes.status === 201, "POST /duplicate duplicates saved request (HTTP 201)");
    const dupReq = (await dupReqRes.json()).request;
    assert(dupReq.name.includes("Copy"), "Duplicated request named with (Copy)");

    // Delete duplicated request
    const delReqRes = await fetch(`${BASE_URL}/_server/collections/${createdCol.id}/requests/${dupReq.id}`, {
      method: "DELETE",
    });
    assert(delReqRes.status === 200, "DELETE /requests/:reqId removes saved request (HTTP 200)");

    // 5. Environment Listing & Defaults
    console.log(`\n--- Step 4: Environment Listing & Defaults ---`);
    const envListRes = await fetch(`${BASE_URL}/_server/environments`);
    assert(envListRes.status === 200, "GET /_server/environments responds with HTTP 200");
    const envListData = await envListRes.json();
    assert(Array.isArray(envListData.environments), "Response contains 'environments' array");
    const envNames = envListData.environments.map((e) => e.name);
    assert(envNames.includes("Local"), "Default environment 'Local' exists");
    assert(envNames.includes("Development"), "Default environment 'Development' exists");
    assert(envNames.includes("Production"), "Default environment 'Production' exists");

    const activeEnvRes = await fetch(`${BASE_URL}/_server/environments/active`);
    assert(activeEnvRes.status === 200, "GET /_server/environments/active responds with HTTP 200");
    const activeEnvData = await activeEnvRes.json();
    assert(Boolean(activeEnvData.environment), "Active environment object returned");

    // 6. Environment CRUD & Variable Interpolation
    console.log(`\n--- Step 5: Environment CRUD & Variable Interpolation ---`);
    const createEnvRes = await fetch(`${BASE_URL}/_server/environments`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "E2E Stage Env",
        description: "Stage environment for M06 verification",
        variables: [
          { key: "baseUrl", value: "https://stage.example.io", enabled: true, isSecret: false },
          { key: "apiKey", value: "secret-stage-token-999", enabled: true, isSecret: true },
        ],
      }),
    });
    assert(createEnvRes.status === 201, "POST /_server/environments creates custom environment (HTTP 201)");
    const createdEnv = (await createEnvRes.json()).environment;

    // Switch active environment
    const switchRes = await fetch(`${BASE_URL}/_server/environments/active`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: createdEnv.id }),
    });
    assert(switchRes.status === 200, "POST /_server/environments/active switches active environment");

    // Variable interpolation
    const interpRes = await fetch(`${BASE_URL}/_server/environments/interpolate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        url: "{{baseUrl}}/api/items?key={{apiKey}}&filter={{unknownParam}}",
        headers: [{ key: "X-Secret", value: "{{apiKey}}" }],
      }),
    });
    assert(interpRes.status === 200, "POST /_server/environments/interpolate resolves template variables");
    const interpData = await interpRes.json();
    assert(interpData.url === "https://stage.example.io/api/items?key=secret-stage-token-999&filter={{unknownParam}}", "Interpolated URL properly replaced variables and preserved unknownParam");
    assert(interpData.missingVariables.includes("unknownParam"), "Correctly detected missing variable 'unknownParam'");
    assert(interpData.appliedVariables.includes("baseUrl"), "Applied variable 'baseUrl' recorded");
    assert(interpData.appliedVariables.includes("apiKey"), "Applied variable 'apiKey' recorded");

    // 7. Request Chaining / Response Extraction
    console.log(`\n--- Step 6: Response Extraction / Request Chaining ---`);
    const mockApiResponse = {
      status: "success",
      auth: {
        token: "jwt-chaining-token-m06-verified",
        expires: 3600,
      },
      user: {
        id: "usr_chain_123",
      },
    };

    const extractRes = await fetch(`${BASE_URL}/_server/environments/extract-variable`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        variableName: "sessionAuthToken",
        jsonPath: "auth.token",
        responseBody: mockApiResponse,
        isSecret: true,
      }),
    });
    assert(extractRes.status === 200, "POST /extract-variable extracts nested JSON value (HTTP 200)");
    const extractData = await extractRes.json();
    assert(extractData.extractedValue === "jwt-chaining-token-m06-verified", "Extracted token matches expected value");

    // Verify extracted variable is in active environment
    const recheckActive = await fetch(`${BASE_URL}/_server/environments/active`);
    const recheckData = await recheckActive.json();
    assert(recheckData.variablesMap.sessionAuthToken === "jwt-chaining-token-m06-verified", "Active environment variable map contains chained sessionAuthToken");

    // 8. Cleanup test resources
    console.log(`\n--- Step 7: Cleanup Test Entities ---`);
    await fetch(`${BASE_URL}/_server/collections/${createdCol.id}`, { method: "DELETE" });
    await fetch(`${BASE_URL}/_server/environments/${createdEnv.id}`, { method: "DELETE" });

    // Ensure active environment reverted safely to Local
    const finalActive = await (await fetch(`${BASE_URL}/_server/environments/active`)).json();
    assert(finalActive.environment.name === "Local", "Active environment reverted safely to 'Local'");

    console.log(`\n======================================================`);
    console.log(` Results: ${passed} / ${total} assertions passed`);
    console.log(` M06 Collections & Environment Manager fully verified!`);
    console.log(`======================================================\n`);
  } catch (err) {
    console.error(`\n[FATAL ERROR]`, err);
    process.exitCode = 1;
  }
}

run();
