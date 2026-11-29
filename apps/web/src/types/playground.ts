export type HttpMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE" | "OPTIONS";

export interface KeyValuePair {
  id: string;
  key: string;
  value: string;
  enabled: boolean;
  description?: string;
}

export interface RequestConfig {
  method: HttpMethod;
  url: string;
  params: KeyValuePair[];
  headers: KeyValuePair[];
  body: string;
  authType: "none" | "bearer" | "basic" | "apikey";
}

export interface ResponseData {
  status: number | null;
  statusText: string;
  ok: boolean;
  durationMs: number;
  sizeBytes: number;
  headers: Record<string, string>;
  data: unknown;
  rawText: string;
  error: string | null;
  timestamp: string;
}

export interface EndpointItem {
  id: string;
  name: string;
  method: HttpMethod;
  path: string;
  category: "Backend System" | "Wiremint Mock" | "Custom Mock";
  description: string;
}

export interface SimulationState {
  latencyMs: number;
  jitterMs: number;
  failureRate: number; // 0 to 100
  failureStatusCode: number;
  timeoutMs: number;
  connectionDropRate: number; // 0 to 100
  enabled: boolean;
}

export type SidebarSection =
  | "overview"
  | "endpoints"
  | "routes"
  | "collections"
  | "history"
  | "scenarios"
  | "settings";

export type RequestTab = "params" | "headers" | "body" | "auth";
export type ResponseTab = "body" | "headers" | "raw";

// -------------------------------------------------------------
// Scenario Studio Types (M04)
// -------------------------------------------------------------

export interface ScenarioMetadata {
  id: string;
  name: string;
  description?: string;
  initialState?: Record<string, unknown>;
}

export interface ScenarioItem extends ScenarioMetadata {
  isActive: boolean;
  category?: "baseline" | "success" | "edge-case" | "failure" | "outage";
  badgeLabel?: string;
  colorScheme?: "emerald" | "amber" | "rose" | "indigo" | "neutral" | "cyan";
}

// -------------------------------------------------------------
// Request Inspector Types (M04)
// -------------------------------------------------------------

export type RequestOutcome = "success" | "error" | "timeout" | "aborted" | "connection-dropped";

export interface InspectedRequestRecord {
  id: string;
  timestamp: string;
  completedAt?: string;
  duration?: number;
  method: string;
  url: string;
  path: string;
  query: Record<string, string | string[]>;
  params?: Record<string, string>;
  matchedRoute?: string;
  scenarioId?: string;
  request: {
    headers: Record<string, unknown>;
    body?: unknown;
  };
  response?: {
    statusCode: number;
    headers: Record<string, unknown>;
    body?: unknown;
  };
  statusCode?: number;
  outcome: RequestOutcome;
  error?: {
    name: string;
    message: string;
    code?: string;
  };
  simulation?: {
    latency?: number;
    failed?: boolean;
    timedOut?: boolean;
    connectionDropped?: boolean;
  };
}

export interface InspectorStats {
  totalRequests: number;
  successfulRequests: number;
  failedRequests: number;
  timeoutRequests: number;
  abortedRequests: number;
  connectionDroppedRequests: number;
  averageDuration: number;
  statusCodes: Record<string, number>;
  methods: Record<string, number>;
  outcomes: Record<string, number>;
}

// -------------------------------------------------------------
// Dynamic Custom Routes Types (M05)
// -------------------------------------------------------------

export interface CustomRoute {
  id: string;
  name: string;
  method: HttpMethod;
  path: string; // e.g. "/products" or "/products/:id"
  statusCode: number;
  headers: Record<string, string>;
  body: unknown;
  delayMs: number;
  enabled: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface CreateCustomRouteInput {
  name: string;
  method: HttpMethod;
  path: string;
  statusCode?: number;
  headers?: Record<string, string>;
  body?: unknown;
  delayMs?: number;
  enabled?: boolean;
}

export interface UpdateCustomRouteInput {
  name?: string;
  method?: HttpMethod;
  path?: string;
  statusCode?: number;
  headers?: Record<string, string>;
  body?: unknown;
  delayMs?: number;
  enabled?: boolean;
}

// -------------------------------------------------------------
// Collections & Saved Requests Types (M06)
// -------------------------------------------------------------

export interface SavedRequest {
  id: string;
  name: string;
  description?: string;
  method: HttpMethod;
  url: string;
  params: KeyValuePair[];
  headers: KeyValuePair[];
  body: string;
  authType: "none" | "bearer" | "basic" | "apikey";
  folder?: string;
  createdAt: string;
  updatedAt: string;
}

export interface Collection {
  id: string;
  name: string;
  description?: string;
  requests: SavedRequest[];
  folders?: string[];
  createdAt: string;
  updatedAt: string;
}

export interface CreateCollectionInput {
  name: string;
  description?: string;
}

export interface UpdateCollectionInput {
  name?: string;
  description?: string;
}

export interface SaveRequestInput {
  name: string;
  description?: string;
  method: HttpMethod;
  url: string;
  params?: KeyValuePair[];
  headers?: KeyValuePair[];
  body?: string;
  authType?: "none" | "bearer" | "basic" | "apikey";
  folder?: string;
}

// -------------------------------------------------------------
// Environment & Variable Interpolation Types (M06)
// -------------------------------------------------------------

export interface EnvironmentVariable {
  id: string;
  key: string;
  value: string;
  enabled: boolean;
  isSecret?: boolean;
  description?: string;
}

export interface Environment {
  id: string;
  name: string;
  description?: string;
  variables: EnvironmentVariable[];
  createdAt: string;
  updatedAt: string;
}

export interface CreateEnvironmentInput {
  name: string;
  description?: string;
  variables?: Array<{
    key: string;
    value: string;
    enabled?: boolean;
    isSecret?: boolean;
  }>;
}

export interface UpdateEnvironmentInput {
  name?: string;
  description?: string;
  variables?: Array<{
    id?: string;
    key: string;
    value: string;
    enabled?: boolean;
    isSecret?: boolean;
  }>;
}

export interface ExtractVariableInput {
  environmentId?: string;
  jsonPath: string;
  responseBody: unknown;
  variableName?: string;
  targetVariable?: string;
  isSecret?: boolean;
}

export interface InterpolationResult {
  resolved: string;
  missingVariables: string[];
  appliedVariables: string[];
}
