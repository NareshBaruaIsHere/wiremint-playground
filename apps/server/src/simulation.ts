import type { SimulationConfig } from "@nareshbarua/wiremint";

export interface SimulationPayload {
  enabled: boolean;
  latency?: {
    fixed?: number;
    min?: number;
    max?: number;
    jitter?: number;
  } | null;
  failure?: {
    rate?: number; // 0 to 1 OR percentage 0 to 100
    statusCode?: number;
    body?: unknown;
  } | null;
  timeout?: {
    after?: number; // ms
    statusCode?: number;
  } | null;
  connection?: {
    dropRate?: number; // 0 to 1 OR percentage 0 to 100
  } | null;
}

export interface NormalizedSimulationState {
  enabled: boolean;
  rawConfig: SimulationConfig | null;
  uiState: {
    latencyMs: number;
    jitterMs: number;
    failureRate: number; // 0 to 100
    failureStatusCode: number;
    timeoutMs: number;
    connectionDropRate: number; // 0 to 100
    enabled: boolean;
  };
}

/**
 * Validates and converts an incoming simulation payload into a strict Wiremint SimulationConfig.
 * Throws an Error with a clear message if values are invalid.
 */
export function parseAndValidateSimulation(payload: unknown): SimulationConfig | false {
  if (typeof payload !== "object" || payload === null) {
    throw new Error("Simulation payload must be a JSON object");
  }

  const p = payload as SimulationPayload;

  // If globally disabled, return false to tell Wiremint to disable simulation
  if (p.enabled === false) {
    return false;
  }

  const config: SimulationConfig = {
    enabled: true,
  };

  // 1. Latency validation
  if (p.latency) {
    const lat = p.latency;
    const hasFixed = lat.fixed !== undefined && lat.fixed !== null;
    const hasMin = lat.min !== undefined && lat.min !== null;
    const hasMax = lat.max !== undefined && lat.max !== null;

    if (hasFixed && (hasMin || hasMax)) {
      throw new Error("Latency configuration cannot specify both 'fixed' and 'min'/'max'");
    }

    if (hasMin !== hasMax) {
      throw new Error("Latency range requires both 'min' and 'max' to be specified");
    }

    if (hasFixed) {
      if (typeof lat.fixed !== "number" || isNaN(lat.fixed) || lat.fixed < 0) {
        throw new Error("Latency 'fixed' must be a non-negative number (>= 0 ms)");
      }
      if (lat.fixed > 30000) {
        throw new Error("Latency 'fixed' must not exceed 30,000 ms (30s safety limit)");
      }
    }

    if (hasMin && hasMax) {
      if (typeof lat.min !== "number" || isNaN(lat.min) || lat.min < 0) {
        throw new Error("Latency 'min' must be a non-negative number (>= 0 ms)");
      }
      if (typeof lat.max !== "number" || isNaN(lat.max) || lat.max < 0) {
        throw new Error("Latency 'max' must be a non-negative number (>= 0 ms)");
      }
      if (lat.min > lat.max) {
        throw new Error(`Latency 'min' (${lat.min}ms) cannot be greater than 'max' (${lat.max}ms)`);
      }
      if (lat.max > 30000) {
        throw new Error("Latency 'max' must not exceed 30,000 ms (30s safety limit)");
      }
    }

    if (lat.jitter !== undefined && lat.jitter !== null) {
      if (typeof lat.jitter !== "number" || isNaN(lat.jitter) || lat.jitter < 0) {
        throw new Error("Latency 'jitter' must be a non-negative number (>= 0 ms)");
      }
      if (lat.jitter > 5000) {
        throw new Error("Latency 'jitter' must not exceed 5,000 ms");
      }
    }

    if (hasFixed || (hasMin && hasMax)) {
      config.latency = {
        fixed: hasFixed ? lat.fixed : undefined,
        min: hasMin ? lat.min : undefined,
        max: hasMax ? lat.max : undefined,
        jitter: lat.jitter !== undefined && lat.jitter !== null ? lat.jitter : undefined,
      };
    }
  }

  // 2. Failure injection validation
  if (p.failure) {
    const fail = p.failure;
    let rate = fail.rate ?? 0;
    // Normalize percentage (e.g. 50 -> 0.5) if > 1
    if (rate > 1 && rate <= 100) {
      rate = rate / 100;
    }

    if (typeof rate !== "number" || isNaN(rate) || rate < 0 || rate > 1) {
      throw new Error("Failure 'rate' must be between 0 and 1 (or 0% to 100%)");
    }

    const statusCode = fail.statusCode !== undefined && fail.statusCode !== null ? fail.statusCode : 500;
    if (typeof statusCode !== "number" || !Number.isInteger(statusCode) || statusCode < 100 || statusCode > 599) {
      throw new Error("Failure 'statusCode' must be a valid HTTP status code integer (100-599)");
    }

    if (rate > 0) {
      config.failure = {
        rate,
        statusCode,
        body: fail.body ?? {
          error: "Simulated Internal Server Error",
          statusCode,
          simulated: true,
          timestamp: new Date().toISOString(),
        },
      };
    }
  }

  // 3. Timeout validation
  if (p.timeout) {
    const t = p.timeout;
    if (t.after !== undefined && t.after !== null) {
      if (typeof t.after !== "number" || isNaN(t.after) || t.after <= 0) {
        throw new Error("Timeout 'after' must be a positive number of milliseconds (> 0 ms)");
      }
      if (t.after > 60000) {
        throw new Error("Timeout 'after' must not exceed 60,000 ms (60s safety limit)");
      }

      const statusCode = t.statusCode !== undefined && t.statusCode !== null ? t.statusCode : 504;
      if (typeof statusCode !== "number" || !Number.isInteger(statusCode) || statusCode < 100 || statusCode > 599) {
        throw new Error("Timeout 'statusCode' must be a valid HTTP status code integer (100-599)");
      }

      config.timeout = {
        after: t.after,
        statusCode,
        body: {
          error: "Simulated Gateway Timeout",
          statusCode,
          simulated: true,
          afterMs: t.after,
          timestamp: new Date().toISOString(),
        },
      };
    }
  }

  // 4. Connection drop validation
  if (p.connection) {
    const conn = p.connection;
    let dropRate = conn.dropRate ?? 0;
    if (dropRate > 1 && dropRate <= 100) {
      dropRate = dropRate / 100;
    }

    if (typeof dropRate !== "number" || isNaN(dropRate) || dropRate < 0 || dropRate > 1) {
      throw new Error("Connection 'dropRate' must be between 0 and 1 (or 0% to 100%)");
    }

    if (dropRate > 0) {
      config.connection = {
        dropRate,
      };
    }
  }

  return config;
}

/**
 * Extracts a normalized UI state from Wiremint's effective SimulationConfig.
 */
export function extractUiState(effectiveConfig: SimulationConfig | undefined): NormalizedSimulationState["uiState"] {
  const isEnabled = effectiveConfig !== undefined && effectiveConfig.enabled !== false;

  return {
    latencyMs: effectiveConfig?.latency?.fixed ?? effectiveConfig?.latency?.min ?? 0,
    jitterMs: effectiveConfig?.latency?.jitter ?? 0,
    failureRate: Math.round((effectiveConfig?.failure?.rate ?? 0) * 100),
    failureStatusCode: effectiveConfig?.failure?.statusCode ?? 500,
    timeoutMs: effectiveConfig?.timeout?.after ?? 5000,
    connectionDropRate: Math.round((effectiveConfig?.connection?.dropRate ?? 0) * 100),
    enabled: isEnabled,
  };
}
