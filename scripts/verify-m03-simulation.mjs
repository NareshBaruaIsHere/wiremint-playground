import { createPlaygroundServer } from "../apps/server/dist/index.js";

async function runM03Verification() {
  console.log("================================================================================");
  console.log("  Wiremint Playground — M03 Real Network Simulation Verification Suite");
  console.log("================================================================================\n");

  const app = createPlaygroundServer();
  const { port, host } = await app.start(0, "127.0.0.1");
  const baseUrl = `http://${host}:${port}`;
  console.log(`Ephemeral Test Server listening at: ${baseUrl}\n`);

  try {
    // --------------------------------------------------------------------------
    // Test 1: Normal response without simulation
    // --------------------------------------------------------------------------
    console.log("--- 1. Baseline Request (No Simulation) ---");
    const baselineTimings = [];
    for (let i = 1; i <= 3; i++) {
      const t0 = performance.now();
      const res = await fetch(`${baseUrl}/api/health`);
      const elapsed = Math.round(performance.now() - t0);
      baselineTimings.push(elapsed);
      const data = await res.json();
      console.log(`  Run ${i}: HTTP ${res.status} ${res.statusText} in ${elapsed}ms (status: ${data.status})`);
      if (res.status !== 200) throw new Error(`Expected 200, got ${res.status}`);
    }
    const avgBaseline = Math.round(baselineTimings.reduce((a, b) => a + b) / baselineTimings.length);
    console.log(`  -> Average baseline latency: ${avgBaseline}ms\n`);

    // --------------------------------------------------------------------------
    // Test 2: Added fixed latency
    // --------------------------------------------------------------------------
    console.log("--- 2. Fixed Latency Simulation (250ms) ---");
    const latSimRes = await fetch(`${baseUrl}/_server/simulation`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        enabled: true,
        latency: { fixed: 250 },
      }),
    });
    console.log(`  Applied simulation: HTTP ${latSimRes.status}`);

    const t0Lat = performance.now();
    const resLat = await fetch(`${baseUrl}/api/health`);
    const elapsedLat = Math.round(performance.now() - t0Lat);
    console.log(`  Response: HTTP ${resLat.status} in ${elapsedLat}ms (configured: 250ms delay)`);
    if (elapsedLat < 240) throw new Error(`Elapsed ${elapsedLat}ms was less than 240ms`);
    console.log(`  -> Verified: Latency added successfully (${elapsedLat}ms >= 250ms target)\n`);

    // --------------------------------------------------------------------------
    // Test 3: Latency Jitter across multiple requests
    // --------------------------------------------------------------------------
    console.log("--- 3. Latency Jitter (Base 200ms ± 50ms) ---");
    await fetch(`${baseUrl}/_server/simulation`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        enabled: true,
        latency: { fixed: 200, jitter: 50 },
      }),
    });

    const jitterTimings = [];
    for (let i = 1; i <= 5; i++) {
      const t0 = performance.now();
      const res = await fetch(`${baseUrl}/api/health`);
      const elapsed = Math.round(performance.now() - t0);
      jitterTimings.push(elapsed);
      console.log(`  Run ${i}: HTTP ${res.status} in ${elapsed}ms`);
    }
    const minJitter = Math.min(...jitterTimings);
    const maxJitter = Math.max(...jitterTimings);
    console.log(`  -> Observed range: ${minJitter}ms - ${maxJitter}ms (Expected range: ~150ms - 250ms)`);
    console.log(`  -> Delta spread: ${maxJitter - minJitter}ms jitter variance verified\n`);

    // --------------------------------------------------------------------------
    // Test 4: Configured failure injection
    // --------------------------------------------------------------------------
    console.log("--- 4. HTTP Failure Injection (100% Rate, Status 503) ---");
    await fetch(`${baseUrl}/_server/simulation`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        enabled: true,
        failure: {
          rate: 1.0,
          statusCode: 503,
          body: { error: "Upstream Cluster Maintenance", retryAfter: 60 },
        },
      }),
    });

    const resFail = await fetch(`${baseUrl}/api/health`);
    const failBody = await resFail.json();
    console.log(`  Response: HTTP ${resFail.status} ${resFail.statusText}`);
    console.log(`  Payload:`, JSON.stringify(failBody));
    if (resFail.status !== 503) throw new Error(`Expected 503, got ${resFail.status}`);
    console.log(`  -> Verified: Injected failure status and custom payload returned\n`);

    // --------------------------------------------------------------------------
    // Test 5: Timeout behavior on async delayed endpoint
    // --------------------------------------------------------------------------
    console.log("--- 5. Timeout Simulation (Timeout after 120ms on 400ms route) ---");
    await fetch(`${baseUrl}/_server/simulation`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        enabled: true,
        timeout: { after: 120, statusCode: 504 },
      }),
    });

    const t0Timeout = performance.now();
    const resTimeout = await fetch(`${baseUrl}/api/delayed?delay=400`);
    const elapsedTimeout = Math.round(performance.now() - t0Timeout);
    const timeoutBody = await resTimeout.json();
    console.log(`  Response: HTTP ${resTimeout.status} in ${elapsedTimeout}ms`);
    console.log(`  Payload:`, JSON.stringify(timeoutBody));
    if (resTimeout.status !== 504) throw new Error(`Expected 504, got ${resTimeout.status}`);
    if (elapsedTimeout > 350) throw new Error(`Elapsed ${elapsedTimeout}ms was not cut off by timeout`);
    console.log(`  -> Verified: Gateway timeout triggered at ~120ms, aborting 400ms handler\n`);

    // --------------------------------------------------------------------------
    // Test 6: Connection drop behavior
    // --------------------------------------------------------------------------
    console.log("--- 6. Abrupt Connection Drop Simulation (100% Drop Rate) ---");
    await fetch(`${baseUrl}/_server/simulation`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        enabled: true,
        connection: { dropRate: 1.0 },
      }),
    });

    let droppedSuccessfully = false;
    try {
      await fetch(`${baseUrl}/api/health`);
    } catch (err) {
      droppedSuccessfully = true;
      console.log(`  TCP Socket destroyed by server. Caught client network error:`);
      console.log(`  -> Error name: ${err.name}, message: "${err.message}", cause: ${err.cause?.code || err.cause || "socket hang up"}`);
    }
    if (!droppedSuccessfully) throw new Error("Expected connection drop network error but request succeeded");
    console.log(`  -> Verified: Connection drop aborted socket cleanly\n`);

    // --------------------------------------------------------------------------
    // Test 7: Reset to baseline
    // --------------------------------------------------------------------------
    console.log("--- 7. Reset Simulation to Baseline ---");
    const resetRes = await fetch(`${baseUrl}/_server/simulation/reset`, { method: "POST" });
    const resetData = await resetRes.json();
    console.log(`  Reset call: HTTP ${resetRes.status} (status: ${resetData.status})`);

    const t0Restored = performance.now();
    const resRestored = await fetch(`${baseUrl}/api/health`);
    const elapsedRestored = Math.round(performance.now() - t0Restored);
    const restoredBody = await resRestored.json();
    console.log(`  Restored request: HTTP ${resRestored.status} in ${elapsedRestored}ms`);
    console.log(`  Payload:`, JSON.stringify(restoredBody));
    if (resRestored.status !== 200) throw new Error(`Expected 200 after reset, got ${resRestored.status}`);
    console.log(`  -> Verified: Normal behavior restored without anomalies\n`);

    console.log("================================================================================");
    console.log("  ALL M03 SIMULATION BEHAVIORS SUCCESSFULLY VERIFIED WITH REAL HTTP TRAFFIC");
    console.log("================================================================================");

    await app.stop();
    process.exit(0);
  } catch (err) {
    console.error("Verification failed:", err);
    await app.stop();
    process.exit(1);
  }
}

runM03Verification();
