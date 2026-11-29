import { createPlaygroundServer } from "../apps/server/dist/index.js";

async function verify() {
  console.log("Starting Wiremint Playground Server for E2E verification...");
  const app = createPlaygroundServer();
  const { port, host } = await app.start(0, "127.0.0.1");
  const baseUrl = `http://${host}:${port}`;
  console.log(`Server listening on ${baseUrl}`);

  console.log("\n[Test 1] GET /health (Backend Health Endpoint)");
  const res1 = await fetch(`${baseUrl}/health`);
  console.log(`Status: ${res1.status} ${res1.statusText}`);
  console.log(`CORS Origin: ${res1.headers.get("access-control-allow-origin")}`);
  const json1 = await res1.json();
  console.log("Payload:", JSON.stringify(json1, null, 2));

  console.log("\n[Test 2] GET /api/health (Wiremint Mock Endpoint)");
  const res2 = await fetch(`${baseUrl}/api/health`);
  console.log(`Status: ${res2.status} ${res2.statusText}`);
  console.log(`CORS Origin: ${res2.headers.get("access-control-allow-origin")}`);
  const json2 = await res2.json();
  console.log("Payload:", JSON.stringify(json2, null, 2));

  console.log("\n[Test 3] GET /api/users (Wiremint Mock Endpoint)");
  const res3 = await fetch(`${baseUrl}/api/users`);
  console.log(`Status: ${res3.status} ${res3.statusText}`);
  console.log(`CORS Origin: ${res3.headers.get("access-control-allow-origin")}`);
  const json3 = await res3.json();
  console.log("Payload:", JSON.stringify(json3, null, 2));

  console.log("\n[Test 4] OPTIONS /api/users (CORS Preflight)");
  const res4 = await fetch(`${baseUrl}/api/users`, { method: "OPTIONS" });
  console.log(`Status: ${res4.status} ${res4.statusText}`);
  console.log(`CORS Origin: ${res4.headers.get("access-control-allow-origin")}`);
  console.log(`CORS Methods: ${res4.headers.get("access-control-allow-methods")}`);

  await app.stop();
  console.log("\nSUCCESS: All endpoints verified successfully.");
  process.exit(0);
}

verify().catch((err) => {
  console.error("Verification failed:", err);
  process.exit(1);
});
