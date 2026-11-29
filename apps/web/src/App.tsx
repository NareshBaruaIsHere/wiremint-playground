import { useState, useEffect, useCallback, useRef, useMemo } from "react";
import type {
  HttpMethod,
  RequestConfig,
  ResponseData,
  EndpointItem,
  SidebarSection,
  SimulationState,
  ScenarioMetadata,
  InspectedRequestRecord,
  InspectorStats,
  CustomRoute,
  CreateCustomRouteInput,
  UpdateCustomRouteInput,
  Collection,
  SavedRequest,
  CreateCollectionInput,
  SaveRequestInput,
  Environment,
  CreateEnvironmentInput,
  UpdateEnvironmentInput,
  ExtractVariableInput,
} from "./types/playground.js";
import { AppShell } from "./components/layout/AppShell.js";
import { Sidebar } from "./components/layout/Sidebar.js";
import { Topbar } from "./components/layout/Topbar.js";
import { RequestBuilder } from "./components/request/RequestBuilder.js";
import { ResponseInspector } from "./components/response/ResponseInspector.js";
import { NetworkSimulator } from "./components/simulation/NetworkSimulator.js";
import { ScenarioStudio } from "./components/scenarios/ScenarioStudio.js";
import { RequestInspectorView } from "./components/inspector/RequestInspectorView.js";
import { RouteBuilderView } from "./components/routes/RouteBuilderView.js";
import { CollectionsView } from "./components/collections/CollectionsView.js";
import { SaveRequestModal } from "./components/collections/SaveRequestModal.js";
import { EnvironmentManagerModal } from "./components/environments/EnvironmentManagerModal.js";
import { ExtractVariableModal } from "./components/environments/ExtractVariableModal.js";
import { interpolateClientString } from "./utils/interpolation.js";
import { API_BASE_URL, buildApiUrl } from "./config.js";
import { ensureHostedSession, isLocalBackendUrl, sessionFetch } from "./utils/sessionClient.js";

const VERIFIED_ENDPOINTS: EndpointItem[] = [
  {
    id: "ep_backend_health",
    name: "Backend System Health",
    method: "GET",
    path: "/health",
    category: "Backend System",
    description: "Backend HTTP server health and Wiremint registration status",
  },
  {
    id: "ep_mock_health",
    name: "Wiremint Mock Health",
    method: "GET",
    path: "/api/health",
    category: "Wiremint Mock",
    description: "Wiremint mock engine health check endpoint",
  },
  {
    id: "ep_mock_users_get",
    name: "Wiremint Mock Users (GET)",
    method: "GET",
    path: "/api/users",
    category: "Wiremint Mock",
    description: "Wiremint mock route returning list of users (reacts to scenarios)",
  },
  {
    id: "ep_mock_users_post",
    name: "Wiremint Mock Users (POST)",
    method: "POST",
    path: "/api/users",
    category: "Wiremint Mock",
    description: "Wiremint mock route creating users (captures request body in inspector)",
  },
  {
    id: "ep_mock_delayed",
    name: "Wiremint Mock Delayed",
    method: "GET",
    path: "/api/delayed",
    category: "Wiremint Mock",
    description: "Configurable delayed endpoint (useful for testing timeout simulation)",
  },
];

export function App() {
  const [baseUrl, setBaseUrl] = useState(API_BASE_URL);
  const [activeSection, setActiveSection] = useState<SidebarSection>("endpoints");
  const [selectedEndpointId, setSelectedEndpointId] = useState<string | null>("ep_mock_health");
  const [isSimulatorOpen, setIsSimulatorOpen] = useState(true);
  const [isBackendHealthy, setIsBackendHealthy] = useState<boolean | null>(null);
  const [sessionError, setSessionError] = useState<string | null>(null);

  // Request Builder State
  const [requestConfig, setRequestConfig] = useState<RequestConfig>({
    method: "GET",
    url: buildApiUrl("/api/health"),
    params: [],
    headers: [
      { id: "h_accept", key: "Accept", value: "application/json", enabled: true },
    ],
    body: "",
    authType: "none",
  });

  const [isLoading, setIsLoading] = useState(false);
  const [response, setResponse] = useState<ResponseData | null>(null);

  // Simulation Controls State (M03)
  const [simulationState, setSimulationState] = useState<SimulationState>({
    latencyMs: 0,
    jitterMs: 0,
    failureRate: 0,
    failureStatusCode: 500,
    timeoutMs: 5000,
    connectionDropRate: 0,
    enabled: false,
  });
  const [isApplyingSimulation, setIsApplyingSimulation] = useState(false);
  const [simulationFeedback, setSimulationFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  // Scenario Studio State (M04)
  const [scenarios, setScenarios] = useState<ScenarioMetadata[]>([]);
  const [activeScenarioId, setActiveScenarioId] = useState<string>("default");
  const [isScenarioLoading, setIsScenarioLoading] = useState(false);
  const [scenarioFeedback, setScenarioFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  // Request Inspector State (M04)
  const [inspectedRequests, setInspectedRequests] = useState<InspectedRequestRecord[]>([]);
  const [inspectorStats, setInspectorStats] = useState<InspectorStats | null>(null);
  const [isInspectorLoading, setIsInspectorLoading] = useState(false);
  const [autoRefreshInspector, setAutoRefreshInspector] = useState(true);

  // Dynamic Custom Routes State (M05)
  const [customRoutes, setCustomRoutes] = useState<CustomRoute[]>([]);
  const [isRoutesLoading, setIsRoutesLoading] = useState(false);

  // Collections & Saved Requests State (M06)
  const [collections, setCollections] = useState<Collection[]>([]);
  const [isCollectionsLoading, setIsCollectionsLoading] = useState(false);
  const [isSaveModalOpen, setIsSaveModalOpen] = useState(false);

  // Environments & Variables State (M06)
  const [environments, setEnvironments] = useState<Environment[]>([]);
  const [activeEnvironmentId, setActiveEnvironmentId] = useState<string>("env_local");
  const [isEnvModalOpen, setIsEnvModalOpen] = useState(false);
  const [isExtractModalOpen, setIsExtractModalOpen] = useState(false);

  const activeEnvironment = useMemo(() => {
    return environments.find((e) => e.id === activeEnvironmentId) || environments[0] || null;
  }, [environments, activeEnvironmentId]);

  const activeEnvironmentVariables = useMemo(() => {
    if (!activeEnvironment) return {};
    const map: Record<string, string> = {};
    for (const v of activeEnvironment.variables) {
      if (v.enabled) {
        map[v.key] = v.value;
      }
    }
    return map;
  }, [activeEnvironment]);

  // Ref to prevent overlapping fetches
  const isFetchingInspectorRef = useRef(false);

  // -------------------------------------------------------------
  // Data Sync Functions
  // -------------------------------------------------------------

  const fetchCollections = useCallback(async (targetBaseUrl: string) => {
    setIsCollectionsLoading(true);
    try {
      const normalized = targetBaseUrl.replace(/\/$/, "");
      const res = await sessionFetch(normalized, `${normalized}/_server/collections`);
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.collections)) {
          setCollections(data.collections);
        }
      }
    } catch {
      // Backend may not be reachable yet
    } finally {
      setIsCollectionsLoading(false);
    }
  }, []);

  const fetchEnvironments = useCallback(async (targetBaseUrl: string) => {
    try {
      const normalized = targetBaseUrl.replace(/\/$/, "");
      const res = await sessionFetch(normalized, `${normalized}/_server/environments`);
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.environments)) {
          setEnvironments(data.environments);
        }
        if (data.activeId || data.activeEnvironmentId) {
          setActiveEnvironmentId(data.activeId || data.activeEnvironmentId);
        }
      }
    } catch {
      // Backend may not be reachable yet
    }
  }, []);

  const fetchScenarios = useCallback(async (targetBaseUrl: string) => {
    try {
      const normalized = targetBaseUrl.replace(/\/$/, "");
      const res = await sessionFetch(normalized, `${normalized}/_server/scenarios`);
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.scenarios)) {
          setScenarios(data.scenarios);
        }
        if (data.activeScenario?.id) {
          setActiveScenarioId(data.activeScenario.id);
        }
      }
    } catch {
      // Backend may not be reachable yet
    }
  }, []);

  const fetchCustomRoutes = useCallback(async (targetBaseUrl: string) => {
    setIsRoutesLoading(true);
    try {
      const normalized = targetBaseUrl.replace(/\/$/, "");
      const res = await sessionFetch(normalized, `${normalized}/_server/routes`);
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.routes)) {
          setCustomRoutes(data.routes);
        }
      }
    } catch {
      // Backend may not be reachable yet
    } finally {
      setIsRoutesLoading(false);
    }
  }, []);

  const fetchInspectorData = useCallback(async (targetBaseUrl: string) => {
    if (isFetchingInspectorRef.current) return;
    isFetchingInspectorRef.current = true;
    try {
      const normalized = targetBaseUrl.replace(/\/$/, "");
      const [recordsRes, statsRes] = await Promise.all([
        sessionFetch(normalized, `${normalized}/_server/requests?limit=100`),
        sessionFetch(normalized, `${normalized}/_server/requests/stats`),
      ]);

      if (recordsRes.ok) {
        const recordsData = await recordsRes.json();
        if (Array.isArray(recordsData.requests)) {
          setInspectedRequests(recordsData.requests);
        }
      }

      if (statsRes.ok) {
        const statsData = await statsRes.json();
        if (statsData.stats) {
          setInspectorStats(statsData.stats);
        }
      }
    } catch {
      // Silent error during polling
    } finally {
      isFetchingInspectorRef.current = false;
    }
  }, []);

  const syncWithBackend = useCallback(
    async (targetBaseUrl: string) => {
      try {
        const normalized = targetBaseUrl.replace(/\/$/, "");
        const res = await fetch(`${normalized}/health`, {
          method: "GET",
          credentials: "include",
        });
        setIsBackendHealthy(res.ok);

        if (res.ok) {
          let healthRequiresSession = false;
          try {
            const healthJson = await res.json();
            healthRequiresSession = Boolean(healthJson?.requireSession);
          } catch {}

          // Initialize hosted session once if remote backend or REQUIRE_SESSION is enabled
          if (!isLocalBackendUrl(normalized) || healthRequiresSession) {
            try {
              setSessionError(null);
              await ensureHostedSession(normalized);
            } catch (err) {
              const msg = err instanceof Error ? err.message : "Failed to initialize session";
              setSessionError(msg);
              return;
            }
          } else {
            setSessionError(null);
          }

          // Sync simulation state
          try {
            const simRes = await sessionFetch(normalized, `${normalized}/_server/simulation`);
            if (simRes.ok) {
              const simData = await simRes.json();
              if (simData.uiState) {
                setSimulationState((prev) => ({
                  ...prev,
                  ...simData.uiState,
                }));
              }
            }
          } catch {}

          // Sync scenarios, inspector, custom routes, collections & environments
          await Promise.all([
            fetchScenarios(normalized),
            fetchInspectorData(normalized),
            fetchCustomRoutes(normalized),
            fetchCollections(normalized),
            fetchEnvironments(normalized),
          ]);
        }
      } catch {
        setIsBackendHealthy(false);
      }
    },
    [fetchScenarios, fetchInspectorData, fetchCustomRoutes, fetchCollections, fetchEnvironments]
  );

  useEffect(() => {
    syncWithBackend(baseUrl);
  }, [baseUrl, syncWithBackend]);

  // Periodic auto-refresh for Request Inspector
  useEffect(() => {
    if (!autoRefreshInspector || isBackendHealthy === false) return;

    const timer = setInterval(() => {
      fetchInspectorData(baseUrl);
    }, 3500);

    return () => clearInterval(timer);
  }, [autoRefreshInspector, isBackendHealthy, baseUrl, fetchInspectorData]);

  // -------------------------------------------------------------
  // Combined Endpoints (Built-in + Custom Mock Routes)
  // -------------------------------------------------------------

  const allEndpoints: EndpointItem[] = useMemo(() => {
    const customItems: EndpointItem[] = customRoutes.map((cr) => ({
      id: `custom_${cr.id}`,
      name: cr.name,
      method: cr.method,
      path: `/api${cr.path}`,
      category: "Custom Mock",
      description: `Custom mock route with status ${cr.statusCode}${cr.delayMs ? ` and ${cr.delayMs}ms delay` : ""}`,
    }));
    return [...VERIFIED_ENDPOINTS, ...customItems];
  }, [customRoutes]);

  // -------------------------------------------------------------
  // Custom Route Actions (M05)
  // -------------------------------------------------------------

  const handleCreateRoute = async (input: CreateCustomRouteInput) => {
    const normalized = baseUrl.replace(/\/$/, "");
    const res = await sessionFetch(normalized, `${normalized}/_server/routes`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    });

    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.message || data.error || `Failed to create route (HTTP ${res.status})`);
    }

    await fetchCustomRoutes(baseUrl);
  };

  const handleUpdateRoute = async (id: string, input: UpdateCustomRouteInput) => {
    const normalized = baseUrl.replace(/\/$/, "");
    const res = await sessionFetch(normalized, `${normalized}/_server/routes/${id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    });

    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.message || data.error || `Failed to update route (HTTP ${res.status})`);
    }

    await fetchCustomRoutes(baseUrl);
  };

  const handleDeleteRoute = async (id: string) => {
    const normalized = baseUrl.replace(/\/$/, "");
    const res = await sessionFetch(normalized, `${normalized}/_server/routes/${id}`, {
      method: "DELETE",
    });

    if (!res.ok) {
      const data = await res.json();
      throw new Error(data.message || data.error || `Failed to delete route (HTTP ${res.status})`);
    }

    await fetchCustomRoutes(baseUrl);
  };

  const handleToggleRoute = async (id: string, enabled: boolean) => {
    const normalized = baseUrl.replace(/\/$/, "");
    const res = await sessionFetch(normalized, `${normalized}/_server/routes/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ enabled }),
    });

    if (!res.ok) {
      const data = await res.json();
      throw new Error(data.message || data.error || `Failed to toggle route (HTTP ${res.status})`);
    }

    await fetchCustomRoutes(baseUrl);
  };

  const handleTestRouteInWorkbench = (route: CustomRoute) => {
    const normalized = baseUrl.replace(/\/$/, "");
    let targetPath = `/api${route.path}`;
    // Replace any dynamic :param segment in the path with a sample value
    targetPath = targetPath.replace(/\/:([a-zA-Z0-9_]+)/g, "/1");

    setSelectedEndpointId(`custom_${route.id}`);
    setRequestConfig({
      method: route.method,
      url: `${normalized}${targetPath}`,
      params: [],
      headers: [
        { id: "h_accept", key: "Accept", value: "application/json", enabled: true },
      ],
      body:
        route.method !== "GET" && route.method !== "OPTIONS"
          ? JSON.stringify({ sample: "payload" }, null, 2)
          : "",
      authType: "none",
    });

    setActiveSection("endpoints");
  };

  // -------------------------------------------------------------
  // Scenario Actions (M04)
  // -------------------------------------------------------------

  const handleSelectScenario = async (scenarioId: string) => {
    setIsScenarioLoading(true);
    setScenarioFeedback(null);
    const normalized = baseUrl.replace(/\/$/, "");

    try {
      const res = await sessionFetch(normalized, `${normalized}/_server/scenarios/active`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ scenarioId }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.message || data.error || `HTTP ${res.status}`);
      }

      setActiveScenarioId(data.activeScenario?.id || scenarioId);
      setScenarioFeedback({
        type: "success",
        text: `Active scenario set to '${data.activeScenario?.name || scenarioId}'. Mock endpoints will now serve this scenario.`,
      });
      setTimeout(() => setScenarioFeedback(null), 4000);
    } catch (err) {
      setScenarioFeedback({
        type: "error",
        text: `Failed to activate scenario: ${err instanceof Error ? err.message : String(err)}`,
      });
    } finally {
      setIsScenarioLoading(false);
    }
  };

  const handleResetScenario = async () => {
    setIsScenarioLoading(true);
    setScenarioFeedback(null);
    const normalized = baseUrl.replace(/\/$/, "");

    try {
      const res = await sessionFetch(normalized, `${normalized}/_server/scenarios/reset`, {
        method: "POST",
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.message || data.error || `HTTP ${res.status}`);
      }

      setActiveScenarioId(data.activeScenario?.id || "default");
      setScenarioFeedback({
        type: "success",
        text: "Scenarios reset to baseline default. Normal responses restored.",
      });
      setTimeout(() => setScenarioFeedback(null), 3500);
    } catch (err) {
      setScenarioFeedback({
        type: "error",
        text: `Failed to reset scenarios: ${err instanceof Error ? err.message : String(err)}`,
      });
    } finally {
      setIsScenarioLoading(false);
    }
  };

  // -------------------------------------------------------------
  // Request Inspector Actions (M04)
  // -------------------------------------------------------------

  const handleRefreshInspector = async () => {
    setIsInspectorLoading(true);
    await fetchInspectorData(baseUrl);
    setIsInspectorLoading(false);
  };

  const handleClearInspector = async () => {
    setIsInspectorLoading(true);
    const normalized = baseUrl.replace(/\/$/, "");
    try {
      const res = await sessionFetch(normalized, `${normalized}/_server/requests`, {
        method: "DELETE",
      });
      if (res.ok) {
        setInspectedRequests([]);
        if (inspectorStats) {
          setInspectorStats({
            totalRequests: 0,
            successfulRequests: 0,
            failedRequests: 0,
            timeoutRequests: 0,
            abortedRequests: 0,
            connectionDroppedRequests: 0,
            averageDuration: 0,
            statusCodes: {},
            methods: {},
            outcomes: {},
          });
        }
      }
    } catch {
      // Handle error
    } finally {
      setIsInspectorLoading(false);
    }
  };

  // -------------------------------------------------------------
  // Simulation Actions (M03)
  // -------------------------------------------------------------

  const handleApplySimulation = async (stateToApply: SimulationState) => {
    setIsApplyingSimulation(true);
    setSimulationFeedback(null);

    const normalized = baseUrl.replace(/\/$/, "");
    const payload = {
      enabled: stateToApply.enabled,
      latency:
        stateToApply.latencyMs > 0
          ? { fixed: stateToApply.latencyMs, jitter: stateToApply.jitterMs }
          : null,
      failure:
        stateToApply.failureRate > 0
          ? {
              rate: stateToApply.failureRate / 100,
              statusCode: stateToApply.failureStatusCode,
            }
          : null,
      timeout:
        stateToApply.timeoutMs < 5000
          ? { after: stateToApply.timeoutMs }
          : null,
      connection:
        stateToApply.connectionDropRate > 0
          ? { dropRate: stateToApply.connectionDropRate / 100 }
          : null,
    };

    try {
      const res = await sessionFetch(normalized, `${normalized}/_server/simulation`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.message || data.error || `HTTP ${res.status}`);
      }

      setSimulationState((prev) => ({
        ...prev,
        ...data.uiState,
      }));

      setSimulationFeedback({
        type: "success",
        text: stateToApply.enabled
          ? "Simulation parameters active in backend Wiremint instance."
          : "Simulation disabled in backend Wiremint instance.",
      });
      setTimeout(() => setSimulationFeedback(null), 4000);
    } catch (err) {
      setSimulationFeedback({
        type: "error",
        text: `Failed to update simulation: ${err instanceof Error ? err.message : String(err)}`,
      });
    } finally {
      setIsApplyingSimulation(false);
    }
  };

  const handleResetSimulation = async () => {
    setIsApplyingSimulation(true);
    setSimulationFeedback(null);

    const normalized = baseUrl.replace(/\/$/, "");
    try {
      const res = await sessionFetch(normalized, `${normalized}/_server/simulation/reset`, {
        method: "POST",
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.message || data.error || `HTTP ${res.status}`);
      }

      setSimulationState({
        latencyMs: 0,
        jitterMs: 0,
        failureRate: 0,
        failureStatusCode: 500,
        timeoutMs: 5000,
        connectionDropRate: 0,
        enabled: false,
      });

      setSimulationFeedback({
        type: "success",
        text: "Simulation reset to default baseline (disabled).",
      });
      setTimeout(() => setSimulationFeedback(null), 3500);
    } catch (err) {
      setSimulationFeedback({
        type: "error",
        text: `Failed to reset simulation: ${err instanceof Error ? err.message : String(err)}`,
      });
    } finally {
      setIsApplyingSimulation(false);
    }
  };

  // -------------------------------------------------------------
  // Collections Actions (M06)
  // -------------------------------------------------------------

  const handleCreateCollection = async (input: CreateCollectionInput) => {
    const normalized = baseUrl.replace(/\/$/, "");
    const res = await sessionFetch(normalized, `${normalized}/_server/collections`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    });
    if (!res.ok) {
      const data = await res.json();
      throw new Error(data.message || data.error || "Failed to create collection");
    }
    await fetchCollections(baseUrl);
  };

  const handleUpdateCollection = async (id: string, name: string, description?: string) => {
    const normalized = baseUrl.replace(/\/$/, "");
    const res = await sessionFetch(normalized, `${normalized}/_server/collections/${id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, description }),
    });
    if (!res.ok) {
      const data = await res.json();
      throw new Error(data.message || data.error || "Failed to update collection");
    }
    await fetchCollections(baseUrl);
  };

  const handleDeleteCollection = async (id: string) => {
    const normalized = baseUrl.replace(/\/$/, "");
    const res = await sessionFetch(normalized, `${normalized}/_server/collections/${id}`, {
      method: "DELETE",
    });
    if (!res.ok) {
      const data = await res.json();
      throw new Error(data.message || data.error || "Failed to delete collection");
    }
    await fetchCollections(baseUrl);
  };

  const handleSaveRequestToCollection = async (collectionId: string, reqInput: SaveRequestInput) => {
    const normalized = baseUrl.replace(/\/$/, "");
    const res = await sessionFetch(normalized, `${normalized}/_server/collections/${collectionId}/requests`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(reqInput),
    });
    if (!res.ok) {
      const data = await res.json();
      throw new Error(data.message || data.error || "Failed to save request");
    }
    await fetchCollections(baseUrl);
  };

  const handleCreateCollectionAndSave = async (newColName: string, reqInput: SaveRequestInput) => {
    const normalized = baseUrl.replace(/\/$/, "");
    const createRes = await sessionFetch(normalized, `${normalized}/_server/collections`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: newColName }),
    });
    if (!createRes.ok) {
      const data = await createRes.json();
      throw new Error(data.message || data.error || "Failed to create collection");
    }
    const created = (await createRes.json()).collection;
    await handleSaveRequestToCollection(created.id, reqInput);
  };

  const handleDuplicateSavedRequest = async (collectionId: string, requestId: string) => {
    const normalized = baseUrl.replace(/\/$/, "");
    const res = await sessionFetch(
      normalized,
      `${normalized}/_server/collections/${collectionId}/requests/${requestId}/duplicate`,
      {
        method: "POST",
      }
    );
    if (!res.ok) {
      const data = await res.json();
      throw new Error(data.message || data.error || "Failed to duplicate request");
    }
    await fetchCollections(baseUrl);
  };

  const handleDeleteSavedRequest = async (collectionId: string, requestId: string) => {
    const normalized = baseUrl.replace(/\/$/, "");
    const res = await sessionFetch(
      normalized,
      `${normalized}/_server/collections/${collectionId}/requests/${requestId}`,
      {
        method: "DELETE",
      }
    );
    if (!res.ok) {
      const data = await res.json();
      throw new Error(data.message || data.error || "Failed to delete request");
    }
    await fetchCollections(baseUrl);
  };

  const handleLoadSavedRequest = (req: SavedRequest) => {
    setRequestConfig({
      method: req.method,
      url: req.url,
      params: req.params ? [...req.params] : [],
      headers: req.headers ? [...req.headers] : [],
      body: req.body || "",
      authType: req.authType || "none",
    });
    setSelectedEndpointId(null);
    setActiveSection("endpoints");
  };

  // -------------------------------------------------------------
  // Environment Actions (M06)
  // -------------------------------------------------------------

  const handleSetActiveEnvironment = async (envId: string) => {
    const normalized = baseUrl.replace(/\/$/, "");
    const res = await sessionFetch(normalized, `${normalized}/_server/environments/active`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: envId }),
    });
    if (!res.ok) {
      const data = await res.json();
      throw new Error(data.message || data.error || "Failed to switch environment");
    }
    setActiveEnvironmentId(envId);
    await fetchEnvironments(baseUrl);
  };

  const handleCreateEnvironment = async (input: CreateEnvironmentInput): Promise<Environment> => {
    const normalized = baseUrl.replace(/\/$/, "");
    const res = await sessionFetch(normalized, `${normalized}/_server/environments`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    });
    if (!res.ok) {
      const data = await res.json();
      throw new Error(data.message || data.error || "Failed to create environment");
    }
    const data = await res.json();
    await fetchEnvironments(baseUrl);
    return data.environment;
  };

  const handleUpdateEnvironment = async (id: string, input: UpdateEnvironmentInput) => {
    const normalized = baseUrl.replace(/\/$/, "");
    const res = await sessionFetch(normalized, `${normalized}/_server/environments/${id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    });
    if (!res.ok) {
      const data = await res.json();
      throw new Error(data.message || data.error || "Failed to update environment");
    }
    await fetchEnvironments(baseUrl);
  };

  const handleDeleteEnvironment = async (id: string) => {
    const normalized = baseUrl.replace(/\/$/, "");
    const res = await sessionFetch(normalized, `${normalized}/_server/environments/${id}`, {
      method: "DELETE",
    });
    if (!res.ok) {
      const data = await res.json();
      throw new Error(data.message || data.error || "Failed to delete environment");
    }
    await fetchEnvironments(baseUrl);
  };

  const handleDuplicateEnvironment = async (id: string) => {
    const normalized = baseUrl.replace(/\/$/, "");
    const res = await sessionFetch(normalized, `${normalized}/_server/environments/${id}/duplicate`, {
      method: "POST",
    });
    if (!res.ok) {
      const data = await res.json();
      throw new Error(data.message || data.error || "Failed to duplicate environment");
    }
    await fetchEnvironments(baseUrl);
  };

  const handleExtractVariable = async (input: ExtractVariableInput) => {
    const normalized = baseUrl.replace(/\/$/, "");
    const res = await sessionFetch(normalized, `${normalized}/_server/environments/extract-variable`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    });
    if (!res.ok) {
      const data = await res.json();
      throw new Error(data.message || data.error || "Failed to extract variable");
    }
    await fetchEnvironments(baseUrl);
  };

  // -------------------------------------------------------------
  // Workbench Actions
  // -------------------------------------------------------------

  const handleSelectEndpoint = (endpoint: EndpointItem) => {
    setSelectedEndpointId(endpoint.id);
    const normalized = baseUrl.replace(/\/$/, "");
    const safePath = endpoint.path.replace(/\/:([a-zA-Z0-9_]+)/g, "/1");
    const targetUrl = `${normalized}${safePath}`;

    setRequestConfig((prev) => ({
      ...prev,
      method: endpoint.method,
      url: targetUrl,
      body:
        endpoint.method === "POST" && !prev.body
          ? JSON.stringify({ name: "Ada Lovelace", role: "pioneer" }, null, 2)
          : prev.body,
    }));
  };

  const handleSendRequest = async () => {
    if (!requestConfig.url.trim()) return;

    setIsLoading(true);
    const start = performance.now();

    const normalizedBase = baseUrl.trim().replace(/\/+$/, "");
    const enabledParams = requestConfig.params.filter((p) => p.enabled && p.key.trim());
    const enabledHeaders = requestConfig.headers.filter((h) => h.enabled && h.key.trim());
    const hasBody = Boolean(
      requestConfig.body.trim() &&
        requestConfig.method !== "GET" &&
        requestConfig.method !== "OPTIONS"
    );

    // Check if any referenced variable is a masked secret ("••••••••"); if so, interpolate server-side
    const referencedVars = new Set<string>([
      ...interpolateClientString(requestConfig.url, activeEnvironmentVariables).appliedVariables,
      ...enabledParams.flatMap((p) => interpolateClientString(p.value, activeEnvironmentVariables).appliedVariables),
      ...enabledHeaders.flatMap((h) => interpolateClientString(h.value, activeEnvironmentVariables).appliedVariables),
      ...(hasBody ? interpolateClientString(requestConfig.body, activeEnvironmentVariables).appliedVariables : []),
    ]);
    const usesMaskedSecret = Array.from(referencedVars).some(
      (k) => activeEnvironmentVariables[k] === "••••••••"
    );

    let resolvedUrlString = interpolateClientString(requestConfig.url, activeEnvironmentVariables).resolved;
    let resolvedParamsList = enabledParams.map((p) => ({
      key: interpolateClientString(p.key.trim(), activeEnvironmentVariables).resolved,
      value: interpolateClientString(p.value, activeEnvironmentVariables).resolved,
    }));
    let resolvedHeadersList = enabledHeaders.map((h) => ({
      key: interpolateClientString(h.key.trim(), activeEnvironmentVariables).resolved,
      value: interpolateClientString(h.value, activeEnvironmentVariables).resolved,
    }));
    let resolvedBody = hasBody
      ? interpolateClientString(requestConfig.body, activeEnvironmentVariables).resolved
      : undefined;

    if (usesMaskedSecret) {
      try {
        const interpRes = await sessionFetch(
          normalizedBase,
          `${normalizedBase}/_server/environments/interpolate`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              environmentId: activeEnvironmentId,
              url: requestConfig.url,
              params: enabledParams.map((p) => ({ key: p.key.trim(), value: p.value })),
              headers: enabledHeaders.map((h) => ({ key: h.key.trim(), value: h.value })),
              body: hasBody ? requestConfig.body : undefined,
            }),
          }
        );
        if (interpRes.ok) {
          const interpData = await interpRes.json();
          if (typeof interpData.url === "string") resolvedUrlString = interpData.url;
          if (Array.isArray(interpData.params)) resolvedParamsList = interpData.params;
          if (Array.isArray(interpData.headers)) resolvedHeadersList = interpData.headers;
          if (hasBody && typeof interpData.body === "string") resolvedBody = interpData.body;
        }
      } catch {
        // Fall back to client-side resolution if backend is unreachable
      }
    }

    const effectiveBase =
      baseUrl.trim() ||
      (typeof window !== "undefined" && window.location ? window.location.origin : "http://localhost");

    let targetUrl: URL;
    try {
      targetUrl = new URL(resolvedUrlString);
    } catch {
      targetUrl = new URL(resolvedUrlString, effectiveBase);
    }

    resolvedParamsList.forEach((p) => {
      targetUrl.searchParams.set(p.key, p.value);
    });

    const headersRecord: Record<string, string> = {};
    resolvedHeadersList.forEach((h) => {
      headersRecord[h.key] = h.value;
    });

    if (hasBody && !headersRecord["Content-Type"]) {
      headersRecord["Content-Type"] = "application/json";
    }

    try {
      const isPlaygroundTarget = targetUrl.toString().startsWith(effectiveBase);
      const res = await (isPlaygroundTarget
        ? sessionFetch(normalizedBase, targetUrl.toString(), {
            method: requestConfig.method,
            headers: headersRecord,
            body: hasBody ? resolvedBody : undefined,
          })
        : fetch(targetUrl.toString(), {
            method: requestConfig.method,
            headers: headersRecord,
            body: hasBody ? resolvedBody : undefined,
          }));

      const durationMs = Math.round(performance.now() - start);

      const resHeaders: Record<string, string> = {};
      res.headers.forEach((val, key) => {
        resHeaders[key] = val;
      });

      const rawText = await res.text();
      let parsedData: unknown = null;
      try {
        parsedData = JSON.parse(rawText);
      } catch {
        parsedData = rawText;
      }

      const sizeBytes = new Blob([rawText]).size;

      const responsePayload: ResponseData = {
        status: res.status,
        statusText: res.statusText,
        ok: res.ok,
        durationMs,
        sizeBytes,
        headers: resHeaders,
        data: parsedData,
        rawText,
        error: res.ok ? null : `HTTP Error ${res.status}: ${res.statusText}`,
        timestamp: new Date().toLocaleTimeString(),
      };

      setResponse(responsePayload);
      setIsBackendHealthy(true);

      // Refresh inspector records immediately
      fetchInspectorData(baseUrl);
    } catch (err) {
      const durationMs = Math.round(performance.now() - start);
      const errorMessage = err instanceof Error ? err.message : String(err);

      const errorPayload: ResponseData = {
        status: null,
        statusText: "Network Error",
        ok: false,
        durationMs,
        sizeBytes: 0,
        headers: {},
        data: null,
        rawText: "",
        error: `Network Connection Error: ${errorMessage}. Verify that backend is running at ${baseUrl}.`,
        timestamp: new Date().toLocaleTimeString(),
      };

      setResponse(errorPayload);
      setIsBackendHealthy(false);

      fetchInspectorData(baseUrl);
    } finally {
      setIsLoading(false);
    }
  };

  // -------------------------------------------------------------
  // Render Workbench View by Active Section
  // -------------------------------------------------------------

  const renderWorkbenchContent = () => {
    if (activeSection === "collections") {
      return (
        <CollectionsView
          collections={collections}
          onLoadRequest={handleLoadSavedRequest}
          onCreateCollection={handleCreateCollection}
          onUpdateCollection={handleUpdateCollection}
          onDeleteCollection={handleDeleteCollection}
          onDuplicateRequest={handleDuplicateSavedRequest}
          onDeleteRequest={handleDeleteSavedRequest}
          activeEnvironmentName={activeEnvironment?.name || "Local"}
        />
      );
    }

    if (activeSection === "routes") {
      return (
        <RouteBuilderView
          routes={customRoutes}
          onCreateRoute={handleCreateRoute}
          onUpdateRoute={handleUpdateRoute}
          onDeleteRoute={handleDeleteRoute}
          onToggleRoute={handleToggleRoute}
          onTestRouteInWorkbench={handleTestRouteInWorkbench}
          baseUrl={baseUrl}
          isLoading={isRoutesLoading}
        />
      );
    }

    if (activeSection === "scenarios") {
      return (
        <ScenarioStudio
          scenarios={scenarios}
          activeScenarioId={activeScenarioId}
          onSelectScenario={handleSelectScenario}
          onResetScenario={handleResetScenario}
          isLoading={isScenarioLoading}
          onNavigateToRequest={() => setActiveSection("endpoints")}
          feedbackMessage={scenarioFeedback}
        />
      );
    }

    if (activeSection === "history") {
      return (
        <RequestInspectorView
          records={inspectedRequests}
          stats={inspectorStats}
          isLoading={isInspectorLoading}
          onRefresh={handleRefreshInspector}
          onClearHistory={handleClearInspector}
          onLoadIntoBuilder={(cfg) => {
            setRequestConfig(cfg);
            setActiveSection("endpoints");
          }}
          onNavigateToWorkbench={() => setActiveSection("endpoints")}
          autoRefresh={autoRefreshInspector}
          onToggleAutoRefresh={setAutoRefreshInspector}
        />
      );
    }

    // Default Workbench: RequestBuilder + ResponseInspector
    return (
      <div style={{ display: "flex", flexDirection: "column", height: "100%" }}>
        {sessionError && (
          <div
            role="alert"
            style={{
              padding: "8px 16px",
              background: "rgba(244, 63, 94, 0.12)",
              borderBottom: "1px solid rgba(244, 63, 94, 0.3)",
              color: "#fda4af",
              fontSize: 12,
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 12,
            }}
          >
            <span>Session initialization failed: {sessionError}</span>
            <button
              type="button"
              onClick={() => syncWithBackend(baseUrl)}
              style={{
                padding: "3px 10px",
                borderRadius: 4,
                border: "1px solid rgba(244, 63, 94, 0.4)",
                color: "#fecdd3",
                fontSize: 11,
              }}
            >
              Retry
            </button>
          </div>
        )}
        <RequestBuilder
          config={requestConfig}
          onChange={setRequestConfig}
          onSend={handleSendRequest}
          isLoading={isLoading}
          onSaveRequest={() => setIsSaveModalOpen(true)}
          activeEnvironmentVariables={activeEnvironmentVariables}
          activeEnvironmentName={activeEnvironment?.name || "Local"}
        />
        <div style={{ flex: 1, minHeight: 0, overflowY: "auto" }}>
          <ResponseInspector
            response={response}
            isLoading={isLoading}
            onExtractVariable={() => setIsExtractModalOpen(true)}
          />
        </div>
      </div>
    );
  };

  return (
    <>
      <AppShell
        sidebar={
          <Sidebar
            activeSection={activeSection}
            onSectionChange={setActiveSection}
            endpoints={allEndpoints}
            selectedEndpointId={selectedEndpointId}
            onSelectEndpoint={handleSelectEndpoint}
            historyCount={inspectedRequests.length}
            activeScenarioId={activeScenarioId}
            routesCount={customRoutes.length}
            collectionsCount={collections.length}
          />
        }
        topbar={
          <Topbar
            baseUrl={baseUrl}
            onBaseUrlChange={(newUrl) => {
              setBaseUrl(newUrl);
              syncWithBackend(newUrl);
            }}
            isBackendHealthy={isBackendHealthy}
            onToggleSimulator={() => setIsSimulatorOpen((prev) => !prev)}
            isSimulatorOpen={isSimulatorOpen}
            activeScenarioId={activeScenarioId}
            onOpenScenarios={() => setActiveSection("scenarios")}
            environments={environments}
            activeEnvironmentId={activeEnvironmentId}
            onSelectEnvironment={handleSetActiveEnvironment}
            onOpenEnvironmentManager={() => setIsEnvModalOpen(true)}
          />
        }
        workbench={renderWorkbenchContent()}
        simulator={
          isSimulatorOpen ? (
            <NetworkSimulator
              state={simulationState}
              onChange={setSimulationState}
              onApply={handleApplySimulation}
              onReset={handleResetSimulation}
              isApplying={isApplyingSimulation}
              feedbackMessage={simulationFeedback}
              onClose={() => setIsSimulatorOpen(false)}
            />
          ) : undefined
        }
      />

      {/* Modals for M06 */}
      {isSaveModalOpen && (
        <SaveRequestModal
          isOpen={isSaveModalOpen}
          onClose={() => setIsSaveModalOpen(false)}
          currentRequest={requestConfig}
          collections={collections}
          onSaveToCollection={handleSaveRequestToCollection}
          onCreateCollectionAndSave={handleCreateCollectionAndSave}
        />
      )}

      {isEnvModalOpen && (
        <EnvironmentManagerModal
          isOpen={isEnvModalOpen}
          onClose={() => setIsEnvModalOpen(false)}
          environments={environments}
          activeEnvironmentId={activeEnvironmentId}
          onSetActiveEnvironment={handleSetActiveEnvironment}
          onCreateEnvironment={handleCreateEnvironment}
          onUpdateEnvironment={handleUpdateEnvironment}
          onDeleteEnvironment={handleDeleteEnvironment}
          onDuplicateEnvironment={handleDuplicateEnvironment}
        />
      )}

      {isExtractModalOpen && response && (
        <ExtractVariableModal
          isOpen={isExtractModalOpen}
          onClose={() => setIsExtractModalOpen(false)}
          responseBody={response.data}
          environments={environments}
          activeEnvironmentId={activeEnvironmentId}
          onExtractVariable={handleExtractVariable}
        />
      )}
    </>
  );
}
