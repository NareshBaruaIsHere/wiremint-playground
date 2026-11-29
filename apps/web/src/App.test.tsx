import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { App } from "./App.js";
import { ensureHostedSession, sessionFetch, isLocalBackendUrl } from "./utils/sessionClient.js";
import { buildApiUrl, normalizeBaseUrl, getDefaultApiBaseUrl, API_BASE_URL } from "./config.js";

// @ts-expect-error - React act environment flag
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

describe("Wiremint Playground — M03 Real Network Simulation Integration", () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    // Reset simulation on backend after each test
    try {
      await fetch("http://127.0.0.1:4000/_server/simulation/reset", { method: "POST" });
    } catch {
      // Ignore if server is not listening
    }

    act(() => {
      root.unmount();
    });
    container.remove();
  });

  it("renders the application shell, sidebar branding, and workspace panels", () => {
    act(() => {
      root.render(<App />);
    });

    // Branding in sidebar
    expect(container.querySelector("h1")?.textContent).toBe("Wiremint");
    expect(container.textContent).toContain("PLAYGROUND");
    expect(container.textContent).toContain("@nareshbarua/wiremint");

    // Navigation sections
    expect(container.textContent).toContain("Overview & Studio");
    expect(container.textContent).toContain("API Endpoints");
    expect(container.textContent).toContain("Collections");
    expect(container.textContent).toContain("Request History");
    expect(container.textContent).toContain("Scenarios");
    expect(container.textContent).toContain("Settings");

    // Endpoint list in sidebar
    expect(container.textContent).toContain("/health");
    expect(container.textContent).toContain("/api/health");
    expect(container.textContent).toContain("/api/users");
    expect(container.textContent).toContain("/api/delayed");

    // Request builder tabs
    expect(container.textContent).toContain("Params");
    expect(container.textContent).toContain("Headers");
    expect(container.textContent).toContain("Body");
    expect(container.textContent).toContain("Auth");

    // Network Simulation panel
    expect(container.textContent).toContain("Network Simulation");
    expect(container.textContent).toContain("Fixed Latency");
    expect(container.textContent).toContain("HTTP Failure Rate");
    expect(container.textContent).toContain("Apply Simulation");
  });

  it("selects and executes GET /health (Backend System Health)", async () => {
    act(() => {
      root.render(<App />);
    });

    const endpointButtons = Array.from(container.querySelectorAll("button")).filter((btn) =>
      btn.textContent?.includes("/health") && !btn.textContent?.includes("/api/health")
    );
    expect(endpointButtons.length).toBeGreaterThan(0);

    await act(async () => {
      endpointButtons[0]?.click();
    });

    const sendButton = Array.from(container.querySelectorAll("button")).find((btn) =>
      btn.textContent?.includes("Send")
    );
    expect(sendButton).toBeDefined();

    await act(async () => {
      sendButton?.click();
    });

    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 200));
    });

    expect(container.textContent).toContain("200 OK");
    expect(container.textContent).toContain("wiremint-playground-backend");
    expect(container.textContent).toContain("healthy");
  });

  it("selects and executes GET /api/health (Wiremint Mock Health)", async () => {
    act(() => {
      root.render(<App />);
    });

    const endpointButtons = Array.from(container.querySelectorAll("button")).filter((btn) =>
      btn.textContent?.includes("/api/health")
    );
    expect(endpointButtons.length).toBeGreaterThan(0);

    await act(async () => {
      endpointButtons[0]?.click();
    });

    const sendButton = Array.from(container.querySelectorAll("button")).find((btn) =>
      btn.textContent?.includes("Send")
    );
    expect(sendButton).toBeDefined();

    await act(async () => {
      sendButton?.click();
    });

    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 200));
    });

    expect(container.textContent).toContain("200 OK");
    expect(container.textContent).toContain("wiremint-mock");
  });

  it("selects and executes GET /api/users (Wiremint Mock Users)", async () => {
    act(() => {
      root.render(<App />);
    });

    const endpointButtons = Array.from(container.querySelectorAll("button")).filter((btn) =>
      btn.textContent?.includes("/api/users")
    );
    expect(endpointButtons.length).toBeGreaterThan(0);

    await act(async () => {
      endpointButtons[0]?.click();
    });

    const sendButton = Array.from(container.querySelectorAll("button")).find((btn) =>
      btn.textContent?.includes("Send")
    );
    expect(sendButton).toBeDefined();

    await act(async () => {
      sendButton?.click();
    });

    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 200));
    });

    expect(container.textContent).toContain("200 OK");
    expect(container.textContent).toContain("Alice Developer");
    expect(container.textContent).toContain("usr_1");
  });

  it("applies real network simulation presets and observes live effect on HTTP responses", async () => {
    act(() => {
      root.render(<App />);
    });

    // 1. Click "Full Outage (503)" preset button
    const outageBtn = Array.from(container.querySelectorAll("button")).find((btn) =>
      btn.textContent?.includes("Full Outage")
    );
    expect(outageBtn).toBeDefined();

    await act(async () => {
      outageBtn?.click();
    });

    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 200));
    });

    expect(container.textContent).toContain("Active");

    // 2. Send request to /api/health - must now fail with 503
    const sendButton = Array.from(container.querySelectorAll("button")).find((btn) =>
      btn.textContent?.includes("Send")
    );
    expect(sendButton).toBeDefined();

    await act(async () => {
      sendButton?.click();
    });

    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 200));
    });

    expect(container.textContent).toContain("503");
    expect(container.textContent).toContain("Simulated Internal Server Error");

    // 3. Click "Reset" button in Network Simulator
    const resetBtn = Array.from(container.querySelectorAll("button")).find((btn) =>
      btn.textContent?.includes("Reset")
    );
    expect(resetBtn).toBeDefined();

    await act(async () => {
      resetBtn?.click();
    });

    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 200));
    });

    expect(container.textContent).toContain("Disabled");

    // 4. Send request again - must now succeed with 200 OK
    await act(async () => {
      sendButton?.click();
    });

    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 200));
    });

    expect(container.textContent).toContain("200 OK");
  });

  it("handles unreachable endpoints gracefully with error notice", async () => {
    act(() => {
      root.render(<App />);
    });

    const urlInput = container.querySelector<HTMLInputElement>(
      'input[placeholder="http://127.0.0.1:4000/api/health"]'
    );
    expect(urlInput).not.toBeNull();

    await act(async () => {
      if (urlInput) {
        const nativeInputValueSetter = Object.getOwnPropertyDescriptor(
          window.HTMLInputElement.prototype,
          "value"
        )?.set;
        nativeInputValueSetter?.call(urlInput, "http://127.0.0.1:59999/api/fail");
        urlInput.dispatchEvent(new Event("input", { bubbles: true }));
      }
    });

    const sendButton = Array.from(container.querySelectorAll("button")).find((btn) =>
      btn.textContent?.includes("Send")
    );
    await act(async () => {
      sendButton?.click();
    });

    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 200));
    });

    expect(container.textContent).toContain("Network Error");
    expect(container.textContent).toContain("Network Connection Error");
  });

  it("navigates to Scenario Studio and renders all predefined API scenarios (M04)", async () => {
    act(() => {
      root.render(<App />);
    });

    // Click "Scenarios" button in sidebar
    const scenariosBtn = Array.from(container.querySelectorAll("button")).find((btn) =>
      btn.textContent?.includes("Scenarios")
    );
    expect(scenariosBtn).toBeDefined();

    await act(async () => {
      scenariosBtn?.click();
    });

    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 150));
    });

    // Check Scenario Studio rendered
    expect(container.textContent).toContain("Scenario Studio");
    expect(container.textContent).toContain("Normal");
    expect(container.textContent).toContain("Empty State");
    expect(container.textContent).toContain("Slow Network");
    expect(container.textContent).toContain("Server Error");
    expect(container.textContent).toContain("Offline");
    expect(container.textContent).toContain("Maintenance");
    expect(container.textContent).toContain("Reset to Baseline");
    expect(container.textContent).toContain("Request-Scoped Scenario Overrides");
  });

  it("navigates to Request Inspector & History and displays inspection controls (M04)", async () => {
    act(() => {
      root.render(<App />);
    });

    // Click "Request History" button in sidebar
    const historyBtn = Array.from(container.querySelectorAll("button")).find((btn) =>
      btn.textContent?.includes("Request History")
    );
    expect(historyBtn).toBeDefined();

    await act(async () => {
      historyBtn?.click();
    });

    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 150));
    });

    // Check Request Inspector rendered
    expect(container.textContent).toContain("Request Inspector & History");
    expect(container.textContent).toContain("Auto-Refresh");
    expect(container.textContent).toContain("Clear History");
    expect(container.querySelector('input[placeholder*="Search"]')).not.toBeNull();
  });

  it("navigates to Route Builder and renders the Route Builder Studio (M05)", async () => {
    act(() => {
      root.render(<App />);
    });

    // Click "Route Builder" in sidebar
    const routeBuilderBtn = Array.from(container.querySelectorAll("button")).find((btn) =>
      btn.textContent?.includes("Route Builder")
    );
    expect(routeBuilderBtn).toBeDefined();

    await act(async () => {
      routeBuilderBtn?.click();
    });

    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 150));
    });

    // Check Route Builder header rendered
    expect(container.textContent).toContain("Dynamic Route Builder & Mock API Studio");
    expect(container.textContent).toContain("New Mock Route");

    // Click "New Mock Route" to open RouteEditorModal
    const newRouteBtn = Array.from(container.querySelectorAll("button")).find((btn) =>
      btn.textContent?.includes("New Mock Route")
    );
    expect(newRouteBtn).toBeDefined();

    await act(async () => {
      newRouteBtn?.click();
    });

    // Modal dialog is open
    expect(container.textContent).toContain("Create New Mock Route");
    expect(container.textContent).toContain("Route Name *");
    expect(container.textContent).toContain("HTTP Method");
    expect(container.textContent).toContain("URL Path *");
    expect(container.textContent).toContain("Response Body (JSON)");

    // Click "Cancel" in modal
    const cancelBtn = Array.from(container.querySelectorAll("button")).find((btn) =>
      btn.textContent?.trim() === "Cancel"
    );
    expect(cancelBtn).toBeDefined();

    await act(async () => {
      cancelBtn?.click();
    });

    // Modal is closed
    expect(container.textContent).not.toContain("Create New Mock Route");
  });

  it("navigates to Collections and displays collection explorer (M06)", async () => {
    act(() => {
      root.render(<App />);
    });

    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 200));
    });

    // Find Collections button in sidebar
    const collectionsNavBtn = Array.from(container.querySelectorAll("button")).find((btn) =>
      btn.textContent?.includes("Collections")
    );
    expect(collectionsNavBtn).toBeDefined();

    await act(async () => {
      collectionsNavBtn?.click();
      await new Promise((resolve) => setTimeout(resolve, 200));
    });

    // Verify Collections header rendered
    expect(container.textContent).toContain("API Collections");
    expect(container.textContent).toContain("New Collection");
  });

  it("opens Save Request modal from RequestBuilder and closes on cancel (M06)", async () => {
    act(() => {
      root.render(<App />);
    });

    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 200));
    });

    // Find Save button in RequestBuilder
    const saveBtn = Array.from(container.querySelectorAll("button")).find(
      (btn) => btn.textContent?.trim() === "Save"
    );
    expect(saveBtn).toBeDefined();

    await act(async () => {
      saveBtn?.click();
    });

    // Modal is visible
    expect(container.textContent).toContain("Save Request");
    expect(container.textContent).toContain("Request Name");
    expect(container.textContent).toContain("Select Collection");

    // Click Cancel
    const cancelBtn = Array.from(container.querySelectorAll("button")).find(
      (btn) => btn.textContent?.trim() === "Cancel"
    );
    expect(cancelBtn).toBeDefined();

    await act(async () => {
      cancelBtn?.click();
    });

    expect(container.textContent).not.toContain("Select Collection");
  });

  it("displays Environment selector in topbar and opens Environment Manager modal (M06)", async () => {
    act(() => {
      root.render(<App />);
    });

    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 200));
    });

    // Topbar has manage environment settings button
    const manageEnvBtn = container.querySelector<HTMLButtonElement>('button[title="Manage Environments"]');
    if (manageEnvBtn) {
      await act(async () => {
        manageEnvBtn.click();
      });

      expect(container.textContent).toContain("Environments & Variables Manager");
      expect(container.textContent).toContain("New Environment");
      expect(container.textContent).toContain("Variables");

      // Close modal
      const closeBtn = Array.from(container.querySelectorAll("button")).find(
        (btn) => btn.textContent?.trim() === "Close"
      );
      if (closeBtn) {
        await act(async () => {
          closeBtn.click();
        });
        expect(container.textContent).not.toContain("Environments & Variables Manager");
      }
    }
  });

  it("creates a new environment with variables and saves it successfully", async () => {
    act(() => {
      root.render(<App />);
    });

    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 200));
    });

    const setReactInputValue = (input: HTMLInputElement, val: string) => {
      const nativeSetter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value")?.set;
      nativeSetter?.call(input, val);
      input.dispatchEvent(new Event("input", { bubbles: true }));
      input.dispatchEvent(new Event("change", { bubbles: true }));
    };

    const manageEnvBtn = container.querySelector<HTMLButtonElement>('button[title="Manage Environments"]');
    expect(manageEnvBtn).toBeDefined();

    await act(async () => {
      manageEnvBtn?.click();
    });

    // Click "New Environment"
    const newEnvBtn = Array.from(container.querySelectorAll("button")).find(
      (btn) => btn.textContent?.includes("New Environment")
    );
    expect(newEnvBtn).toBeDefined();

    await act(async () => {
      newEnvBtn?.click();
    });

    // Verify name input is present and type environment name
    const nameInput = container.querySelector<HTMLInputElement>(
      'input[placeholder="Environment Name (e.g. Staging)"]'
    );
    expect(nameInput).toBeDefined();

    await act(async () => {
      if (nameInput) {
        setReactInputValue(nameInput, "Staging Unit Test");
      }
    });

    // Click "Add Variable"
    const addVarBtn = Array.from(container.querySelectorAll("button")).find(
      (btn) => btn.textContent?.includes("Add Variable")
    );
    expect(addVarBtn).toBeDefined();

    await act(async () => {
      addVarBtn?.click();
    });

    // Fill first variable: baseUrl
    const keyInputs = container.querySelectorAll<HTMLInputElement>('input[placeholder="e.g. baseUrl"]');
    const valInputs = container.querySelectorAll<HTMLInputElement>('input[placeholder*="Value"]');
    expect(keyInputs.length).toBeGreaterThanOrEqual(1);

    await act(async () => {
      const firstKey = keyInputs[keyInputs.length - 1];
      const firstVal = valInputs[valInputs.length - 1];
      if (firstKey) {
        setReactInputValue(firstKey, "baseUrl");
      }
      if (firstVal) {
        setReactInputValue(firstVal, "http://127.0.0.1:4000");
      }
    });

    // Add second variable: appRole
    await act(async () => {
      addVarBtn?.click();
    });

    const keyInputs2 = container.querySelectorAll<HTMLInputElement>('input[placeholder="e.g. baseUrl"]');
    const valInputs2 = container.querySelectorAll<HTMLInputElement>('input[placeholder*="Value"]');

    await act(async () => {
      const secondKey = keyInputs2[keyInputs2.length - 1];
      const secondVal = valInputs2[valInputs2.length - 1];
      if (secondKey) {
        setReactInputValue(secondKey, "appRole");
      }
      if (secondVal) {
        setReactInputValue(secondVal, "admin");
      }
    });

    // Click Create Environment
    const createBtn = Array.from(container.querySelectorAll("button")).find(
      (btn) => btn.textContent?.includes("Create Environment") || btn.textContent?.includes("Save Changes")
    );
    expect(createBtn).toBeDefined();

    await act(async () => {
      createBtn?.click();
    });

    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 500));
    });

    // Verify modal content updated
    expect(container.textContent).toContain("created successfully");

    // Close modal
    const closeBtn = Array.from(container.querySelectorAll("button")).find(
      (btn) => btn.textContent?.trim() === "Close"
    );
    await act(async () => {
      closeBtn?.click();
    });

    expect(container.textContent).not.toContain("Environments & Variables Manager");

    // Reopen modal and confirm environment and variables persist
    await act(async () => {
      manageEnvBtn?.click();
    });

    expect(container.textContent).toContain("Environments & Variables Manager");
    expect(container.textContent).toContain("Staging Unit Test");

    // Select the created environment button
    const stagingBtn = Array.from(container.querySelectorAll("button")).find(
      (btn) => btn.textContent?.includes("Staging Unit Test")
    );
    expect(stagingBtn).toBeDefined();

    await act(async () => {
      stagingBtn?.click();
    });

    // Check that both variables are present in the table
    expect(container.querySelector('input[value="baseUrl"]')).toBeDefined();
    expect(container.querySelector('input[value="http://127.0.0.1:4000"]')).toBeDefined();
    expect(container.querySelector('input[value="appRole"]')).toBeDefined();
    expect(container.querySelector('input[value="admin"]')).toBeDefined();

    // Click "Set as Active"
    const setActiveBtn = Array.from(container.querySelectorAll("button")).find(
      (btn) => btn.textContent?.includes("Set as Active")
    );
    if (setActiveBtn) {
      await act(async () => {
        setActiveBtn.click();
      });

      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 300));
      });
    }

    // Close modal
    const closeBtn2 = Array.from(container.querySelectorAll("button")).find(
      (btn) => btn.textContent?.trim() === "Close"
    );
    await act(async () => {
      closeBtn2?.click();
    });

    // Verify topbar environment dropdown reflects Staging Unit Test
    const topbarSelect = container.querySelector<HTMLSelectElement>("header select");
    expect(topbarSelect).toBeDefined();
    expect(topbarSelect?.selectedOptions[0]?.text).toContain("Staging Unit Test");
  });

  it("resolves variable interpolation in URL and alerts on missing variables (M06)", async () => {
    act(() => {
      root.render(<App />);
    });

    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 200));
    });

    // Enter URL with templated variables into RequestBuilder input
    const urlInput = container.querySelector<HTMLInputElement>('input[placeholder="http://127.0.0.1:4000/api/health"]');
    expect(urlInput).toBeDefined();

    const setReactInputValue = (input: HTMLInputElement, val: string) => {
      const nativeSetter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value")?.set;
      nativeSetter?.call(input, val);
      input.dispatchEvent(new Event("input", { bubbles: true }));
      input.dispatchEvent(new Event("change", { bubbles: true }));
    };

    await act(async () => {
      if (urlInput) {
        setReactInputValue(urlInput, "{{baseUrl}}/api/users?role={{appRole}}&extra={{nonExistent}}");
      }
    });

    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 200));
    });

    // The interpolation banner should appear showing the resolved URL and missing variable warning
    expect(container.textContent).toContain("Resolved (");
    expect(container.textContent).toContain("http://127.0.0.1:4000/api/users?role=admin&extra={{nonExistent}}");
    expect(container.textContent).toContain("Missing: {{nonExistent}}");
  });

  it("extracts response value into active environment variable via ExtractVariableModal (M06)", async () => {
    act(() => {
      root.render(<App />);
    });

    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 200));
    });

    // Select GET /api/users
    const usersBtn = Array.from(container.querySelectorAll("button")).find(
      (btn) => btn.textContent?.includes("GET") && btn.textContent?.includes("/api/users")
    );
    expect(usersBtn).toBeDefined();

    await act(async () => {
      usersBtn?.click();
    });

    // Send request
    const sendBtn = Array.from(container.querySelectorAll("button")).find(
      (btn) => btn.textContent?.includes("Send")
    );
    expect(sendBtn).toBeDefined();

    await act(async () => {
      sendBtn?.click();
    });

    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 300));
    });

    // Confirm response arrived with 200 OK
    expect(container.textContent).toContain("200");

    // Click "Extract Variable" in response viewer
    const extractBtn = Array.from(container.querySelectorAll("button")).find(
      (btn) => btn.textContent?.includes("Extract Variable")
    );
    expect(extractBtn).toBeDefined();

    await act(async () => {
      extractBtn?.click();
    });

    // ExtractVariableModal should be open
    expect(container.textContent).toContain("Extract Value to Variable");

    const setReactInputValue = (input: HTMLInputElement, val: string) => {
      const nativeSetter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value")?.set;
      nativeSetter?.call(input, val);
      input.dispatchEvent(new Event("input", { bubbles: true }));
      input.dispatchEvent(new Event("change", { bubbles: true }));
    };

    // Set jsonPath = users[0].id
    const pathInput = container.querySelector<HTMLInputElement>('input[placeholder="e.g. token or data.user.id"]');
    expect(pathInput).toBeDefined();

    await act(async () => {
      if (pathInput) {
        setReactInputValue(pathInput, "users[0].id");
      }
    });

    // Set variableName = firstUserId
    const varNameInput = container.querySelector<HTMLInputElement>(
      'input[placeholder="e.g. authToken or currentUserId"]'
    );
    expect(varNameInput).toBeDefined();

    await act(async () => {
      if (varNameInput) {
        setReactInputValue(varNameInput, "firstUserId");
      }
    });

    // Check that live preview found "usr_1"
    expect(container.textContent).toContain("usr_1");

    // Submit the form
    const saveToEnvBtn = Array.from(container.querySelectorAll("button")).find(
      (btn) => btn.textContent?.includes("Save to Environment")
    );
    expect(saveToEnvBtn).toBeDefined();

    await act(async () => {
      saveToEnvBtn?.click();
    });

    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 300));
    });

    // Modal should close on success
    expect(container.textContent).not.toContain("Extract Value to Variable");
  });
});

describe("M07.3: Hosted Session Client", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("distinguishes localhost backends from remote hosted backends", () => {
    expect(isLocalBackendUrl("http://127.0.0.1:4000")).toBe(true);
    expect(isLocalBackendUrl("http://localhost:4000")).toBe(true);
    expect(isLocalBackendUrl("https://api.wiremint.dev")).toBe(false);
  });

  it("reuses an existing valid session cookie and deduplicates concurrent initialization", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      expect(init?.credentials).toBe("include");
      const url = String(input);
      if (url.endsWith("/_server/sessions/current")) {
        return new Response(
          JSON.stringify({ status: "ok", sessionId: "sess_existing_1234567890abcdef", isLocalDefault: false }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      throw new Error(`Unexpected URL: ${url}`);
    });

    const [a, b, c] = await Promise.all([
      ensureHostedSession("https://api.wiremint.dev"),
      ensureHostedSession("https://api.wiremint.dev"),
      ensureHostedSession("https://api.wiremint.dev"),
    ]);

    expect(a).toBe("sess_existing_1234567890abcdef");
    expect(b).toBe("sess_existing_1234567890abcdef");
    expect(c).toBe("sess_existing_1234567890abcdef");
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  it("recovers from an expired session by creating a fresh session once and retrying", async () => {
    let collectionsCalls = 0;
    let createCalls = 0;

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      expect(init?.credentials).toBe("include");
      const url = String(input);
      if (url.endsWith("/_server/collections")) {
        collectionsCalls++;
        if (collectionsCalls === 1) {
          return new Response(JSON.stringify({ error: "SessionExpired" }), { status: 401 });
        }
        return new Response(JSON.stringify({ status: "ok", collections: [] }), { status: 200 });
      }
      if (url.endsWith("/_server/sessions")) {
        createCalls++;
        return new Response(JSON.stringify({ sessionId: "sess_fresh_1234567890abcdef" }), { status: 201 });
      }
      throw new Error(`Unexpected URL: ${url}`);
    });

    const res = await sessionFetch("https://api.wiremint.dev", "https://api.wiremint.dev/_server/collections");
    expect(res.status).toBe(200);
    expect(createCalls).toBe(1);
    expect(collectionsCalls).toBe(2);
  });

  it("throws a descriptive error when hosted session creation fails", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith("/_server/sessions/current")) {
        return new Response(JSON.stringify({ error: "SessionRequired" }), { status: 401 });
      }
      if (url.endsWith("/_server/sessions")) {
        return new Response(JSON.stringify({ error: "TooManyRequests", message: "Rate limit exceeded" }), {
          status: 429,
        });
      }
      throw new Error(`Unexpected URL: ${url}`);
    });

    await expect(ensureHostedSession("https://api.wiremint.dev")).rejects.toThrow(
      "Failed to initialize hosted session (HTTP 429): Rate limit exceeded"
    );
  });

  describe("Single-Origin & Same-Origin Configuration", () => {
    it("handles relative and explicit base URLs in buildApiUrl and normalizeBaseUrl", () => {
      // Relative / empty base URL
      expect(buildApiUrl("/api/health", "")).toBe("/api/health");
      expect(buildApiUrl("api/health", "")).toBe("/api/health");
      expect(normalizeBaseUrl("")).toBe("");
      expect(normalizeBaseUrl("   ")).toBe("");
      expect(normalizeBaseUrl("/")).toBe("");

      // Explicit base URL
      expect(buildApiUrl("/api/health", "https://api.example.com/")).toBe("https://api.example.com/api/health");
      expect(buildApiUrl("api/health", "http://127.0.0.1:4000")).toBe("http://127.0.0.1:4000/api/health");
      expect(normalizeBaseUrl("http://127.0.0.1:4000///")).toBe("http://127.0.0.1:4000");

      // Default URL exists and is string
      expect(typeof getDefaultApiBaseUrl()).toBe("string");
      expect(typeof API_BASE_URL).toBe("string");
    });

    it("supports relative URLs in sessionFetch for same-origin requests", async () => {
      vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
        const url = String(input);
        expect(init?.credentials).toBe("include");
        if (url === "/_server/collections") {
          return new Response(JSON.stringify({ status: "ok", collections: [] }), { status: 200 });
        }
        throw new Error(`Unexpected URL: ${url}`);
      });

      const res = await sessionFetch("", "/_server/collections");
      expect(res.status).toBe(200);
      const data = await res.json();
      expect(data.status).toBe("ok");
    });

    it("correctly identifies local vs hosted/remote URLs in isLocalBackendUrl", () => {
      expect(isLocalBackendUrl("http://127.0.0.1:4000")).toBe(true);
      expect(isLocalBackendUrl("http://localhost:5173")).toBe(true);
      expect(isLocalBackendUrl("http://[::1]:4000")).toBe(true);
      expect(isLocalBackendUrl("https://wiremint.onrender.com")).toBe(false);
      expect(isLocalBackendUrl("https://example.com")).toBe(false);
    });
  });
});
