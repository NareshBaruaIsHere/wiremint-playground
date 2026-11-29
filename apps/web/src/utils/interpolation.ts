/**
 * Safe client-side environment variable interpolator.
 * Replaces {{variableName}} with values from active environment without eval.
 */
export interface ClientInterpolationResult {
  resolved: string;
  missingVariables: string[];
  appliedVariables: string[];
}

export function interpolateClientString(
  text: string,
  variables: Record<string, string>
): ClientInterpolationResult {
  if (!text || typeof text !== "string") {
    return { resolved: text || "", missingVariables: [], appliedVariables: [] };
  }

  const missing = new Set<string>();
  const applied = new Set<string>();

  const resolved = text.replace(/\{\{([a-zA-Z0-9_.-]+)\}\}/g, (match, varName) => {
    if (varName === "__proto__" || varName === "constructor" || varName === "prototype") {
      missing.add(varName);
      return match;
    }
    if (Object.prototype.hasOwnProperty.call(variables, varName)) {
      applied.add(varName);
      return variables[varName];
    }
    missing.add(varName);
    return match;
  });

  return {
    resolved,
    missingVariables: Array.from(missing),
    appliedVariables: Array.from(applied),
  };
}

export function extractJsonValueClient(target: unknown, jsonPath: string): unknown {
  if (target === undefined || target === null || !jsonPath || typeof jsonPath !== "string") {
    return undefined;
  }

  const cleaned = jsonPath.trim();
  if (!cleaned) return undefined;

  const segments = cleaned
    .replace(/\[(\w+)\]/g, ".$1")
    .split(".")
    .filter(Boolean);

  let current: any = target;
  for (const seg of segments) {
    if (seg === "__proto__" || seg === "constructor" || seg === "prototype") {
      return undefined;
    }
    if (current === undefined || current === null) return undefined;
    if (typeof current !== "object") return undefined;
    current = current[seg];
  }

  return current;
}
