import { fileURLToPath } from "node:url";
import { createPlaygroundServer } from "./server.js";

export { createPlaygroundServer, isBackendRoute, STATIC_MIME_TYPES } from "./server.js";
export { createPlaygroundWiremint } from "./wiremint.js";
export { parseAndValidateSimulation, extractUiState } from "./simulation.js";

// Check if file is being executed directly
const normalizedArgv = process.argv[1]?.replace(/\\/g, "/");
const isMain = Boolean(
  normalizedArgv &&
    (normalizedArgv === fileURLToPath(import.meta.url).replace(/\\/g, "/") ||
      normalizedArgv.endsWith("src/index.ts") ||
      normalizedArgv.endsWith("dist/index.js"))
);

if (isMain) {
  const port = Number(process.env.PORT || 4000);
  const defaultHost = process.env.NODE_ENV === "production" ? "0.0.0.0" : "127.0.0.1";
  const host = process.env.HOST || defaultHost;
  const app = createPlaygroundServer();

  app.start(port, host).then(({ port, host }) => {
    console.log(`[wiremint-playground-backend] Server running at http://${host}:${port}`);
    console.log(`  - Backend Health: http://${host}:${port}/health`);
    console.log(`  - Simulation Control: http://${host}:${port}/_server/simulation`);
    console.log(`  - Wiremint Mock Health: http://${host}:${port}/api/health`);
    console.log(`  - Wiremint Mock Users: http://${host}:${port}/api/users`);
    console.log(`  - Wiremint Mock Delayed: http://${host}:${port}/api/delayed`);
  }).catch((err) => {
    console.error("Failed to start server:", err);
    process.exit(1);
  });
}
