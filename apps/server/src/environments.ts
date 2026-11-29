import fs from "node:fs";
import path from "node:path";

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
  variables?: EnvironmentVariable[];
}

export interface UpdateEnvironmentInput {
  name?: string;
  description?: string;
  variables?: EnvironmentVariable[];
}

export interface ExtractVariableInput {
  environmentId?: string; // defaults to active environment
  jsonPath: string; // e.g. "data.token", "token", "items[0].id"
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

export function extractJsonValue(target: unknown, jsonPath: string): unknown {
  if (target === undefined || target === null || !jsonPath || typeof jsonPath !== "string") {
    return undefined;
  }

  const cleanedPath = jsonPath.trim();
  if (!cleanedPath) return undefined;

  // Normalize brackets e.g. data[0].id -> data.0.id
  const segments = cleanedPath
    .replace(/\[(\w+)\]/g, ".$1")
    .split(".")
    .filter(Boolean);

  let current: any = target;
  for (const seg of segments) {
    // Prototype pollution guard
    if (seg === "__proto__" || seg === "constructor" || seg === "prototype") {
      return undefined;
    }
    if (current == null || typeof current !== "object") {
      return undefined;
    }
    current = current[seg];
  }
  return current;
}

export function interpolateEnvironmentVariables(
  text: string,
  variables: Record<string, string>
): InterpolationResult {
  if (!text || typeof text !== "string") {
    return { resolved: text || "", missingVariables: [], appliedVariables: [] };
  }

  const missingSet = new Set<string>();
  const appliedSet = new Set<string>();

  const resolved = text.replace(/\{\{([a-zA-Z0-9_.-]+)\}\}/g, (match, varName) => {
    // Prototype pollution guard
    if (varName === "__proto__" || varName === "constructor" || varName === "prototype") {
      missingSet.add(varName);
      return match;
    }
    if (Object.prototype.hasOwnProperty.call(variables, varName)) {
      appliedSet.add(varName);
      return String(variables[varName]);
    }
    missingSet.add(varName);
    return match; // preserve unmatched template token
  });

  return {
    resolved,
    missingVariables: Array.from(missingSet),
    appliedVariables: Array.from(appliedSet),
  };
}

const DEFAULT_ENVIRONMENTS_SEED: Environment[] = [
  {
    id: "env_local",
    name: "Local",
    description: "Local development server environment (default)",
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    variables: [
      { id: "var_1", key: "baseUrl", value: "http://127.0.0.1:4000", enabled: true, description: "Backend target base URL" },
      { id: "var_2", key: "apiVersion", value: "v1", enabled: true, description: "API release version segment" },
      { id: "var_3", key: "defaultUserId", value: "usr_1", enabled: true, description: "Sample developer user ID" },
    ],
  },
  {
    id: "env_dev",
    name: "Development",
    description: "Staging/Development remote environment",
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    variables: [
      { id: "var_1", key: "baseUrl", value: "https://dev.example.com", enabled: true, description: "Development server domain" },
      { id: "var_2", key: "apiVersion", value: "v1", enabled: true, description: "API release version segment" },
      { id: "var_3", key: "defaultUserId", value: "usr_dev_100", enabled: true, description: "Development test user ID" },
    ],
  },
  {
    id: "env_prod",
    name: "Production",
    description: "Production live API environment",
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    variables: [
      { id: "var_1", key: "baseUrl", value: "https://api.example.com", enabled: true, description: "Production primary domain" },
      { id: "var_2", key: "apiVersion", value: "v1", enabled: true, description: "API release version segment" },
      { id: "var_3", key: "defaultUserId", value: "usr_prod_live", enabled: true, description: "Production user ID" },
    ],
  },
];

export class EnvironmentRegistry {
  private environments: Map<string, Environment> = new Map();
  private activeId: string = "env_local";
  private storageFilePath: string | null = null;

  constructor(storageFilePath?: string) {
    if (storageFilePath) {
      this.storageFilePath = storageFilePath;
      this.loadFromDisk();
    } else {
      for (const env of DEFAULT_ENVIRONMENTS_SEED) {
        this.environments.set(env.id, { ...env, variables: [...env.variables] });
      }
    }
  }

  private normalizeVariables(variables?: any[]): EnvironmentVariable[] {
    if (!Array.isArray(variables)) return [];
    return variables.map((v, idx) => {
      const id =
        v && typeof v.id === "string" && v.id.trim() && !v.id.startsWith("tmp_")
          ? v.id.trim()
          : `var_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}_${idx}`;
      return {
        id,
        key: typeof v?.key === "string" ? v.key.trim() : "",
        value: v?.value !== undefined && v?.value !== null ? String(v.value) : "",
        enabled: v?.enabled !== false,
        isSecret: Boolean(v?.isSecret),
        description: typeof v?.description === "string" ? v.description : undefined,
      };
    });
  }

  private loadFromDisk(): void {
    if (!this.storageFilePath) return;

    try {
      if (fs.existsSync(this.storageFilePath)) {
        const raw = fs.readFileSync(this.storageFilePath, "utf8");
        if (raw.trim()) {
          const parsed = JSON.parse(raw);
          if (parsed && typeof parsed === "object") {
            const list = Array.isArray(parsed.environments) ? parsed.environments : [];
            for (const item of list) {
              if (item && typeof item === "object" && item.id && item.name) {
                this.environments.set(item.id, {
                  ...item,
                  variables: this.normalizeVariables(item.variables),
                });
              }
            }
            if (parsed.activeId && this.environments.has(parsed.activeId)) {
              this.activeId = parsed.activeId;
            }
          }
        }
      } else {
        // Seed initial environments
        for (const env of DEFAULT_ENVIRONMENTS_SEED) {
          this.environments.set(env.id, { ...env, variables: [...env.variables] });
        }
        this.activeId = "env_local";
        this.saveToDisk();
      }
    } catch (err) {
      console.warn(`[EnvironmentRegistry] Could not load persisted environments from ${this.storageFilePath}:`, err);
      if (this.environments.size === 0) {
        for (const env of DEFAULT_ENVIRONMENTS_SEED) {
          this.environments.set(env.id, { ...env, variables: [...env.variables] });
        }
      }
    }
  }

  private saveToDisk(): void {
    if (!this.storageFilePath) return;

    try {
      const dir = path.dirname(this.storageFilePath);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }

      const tempFile = `${this.storageFilePath}.tmp.${Date.now()}`;
      const payload = {
        activeId: this.activeId,
        environments: Array.from(this.environments.values()),
      };
      fs.writeFileSync(tempFile, JSON.stringify(payload, null, 2), "utf8");
      fs.renameSync(tempFile, this.storageFilePath);
    } catch (err) {
      console.error(`[EnvironmentRegistry] Failed to persist environments to ${this.storageFilePath}:`, err);
    }
  }

  public list(): Environment[] {
    return Array.from(this.environments.values());
  }

  public get(id: string): Environment | undefined {
    return this.environments.get(id);
  }

  public getActiveId(): string {
    return this.activeId;
  }

  public getActive(): Environment {
    return this.environments.get(this.activeId) || this.list()[0] || DEFAULT_ENVIRONMENTS_SEED[0];
  }

  public setActiveId(id: string): Environment {
    if (!this.environments.has(id)) {
      throw new Error(`Environment '${id}' not found`);
    }
    this.activeId = id;
    this.saveToDisk();
    return this.getActive();
  }

  public getVariablesMap(envId?: string): Record<string, string> {
    const env = envId ? this.environments.get(envId) : this.getActive();
    if (!env) return {};

    const map: Record<string, string> = {};
    for (const v of env.variables) {
      if (v.enabled && v.key.trim()) {
        map[v.key.trim()] = v.value;
      }
    }
    return map;
  }

  public create(input: CreateEnvironmentInput): Environment {
    if (!input || !input.name || !input.name.trim()) {
      throw new Error("Environment name is required");
    }

    const id = `env_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
    const now = new Date().toISOString();

    const newEnv: Environment = {
      id,
      name: input.name.trim(),
      description: input.description?.trim() || "",
      variables: this.normalizeVariables(input.variables),
      createdAt: now,
      updatedAt: now,
    };

    this.environments.set(id, newEnv);
    this.saveToDisk();
    return newEnv;
  }

  public update(id: string, input: UpdateEnvironmentInput): Environment {
    const existing = this.environments.get(id);
    if (!existing) {
      throw new Error(`Environment '${id}' not found`);
    }

    if (input.name !== undefined && !input.name.trim()) {
      throw new Error("Environment name cannot be empty");
    }

    const updated: Environment = {
      ...existing,
      name: input.name !== undefined ? input.name.trim() : existing.name,
      description: input.description !== undefined ? input.description.trim() : existing.description,
      variables: input.variables !== undefined ? this.normalizeVariables(input.variables) : existing.variables,
      updatedAt: new Date().toISOString(),
    };

    this.environments.set(id, updated);
    this.saveToDisk();
    return updated;
  }

  public delete(id: string): boolean {
    if (this.environments.size <= 1) {
      throw new Error("Cannot delete the only remaining environment");
    }

    const existed = this.environments.delete(id);
    if (existed) {
      if (this.activeId === id) {
        this.activeId = this.list()[0].id;
      }
      this.saveToDisk();
    }
    return existed;
  }

  public duplicate(id: string): Environment {
    const existing = this.environments.get(id);
    if (!existing) {
      throw new Error(`Environment '${id}' not found`);
    }

    const now = new Date().toISOString();
    const duplicated: Environment = {
      ...existing,
      id: `env_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      name: `${existing.name} (Copy)`,
      variables: existing.variables.map((v) => ({ ...v, id: `var_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}` })),
      createdAt: now,
      updatedAt: now,
    };

    this.environments.set(duplicated.id, duplicated);
    this.saveToDisk();
    return duplicated;
  }

  public setVariable(
    envId: string,
    key: string,
    value: string,
    isSecret: boolean = false
  ): EnvironmentVariable {
    const env = this.environments.get(envId);
    if (!env) {
      throw new Error(`Environment '${envId}' not found`);
    }

    const trimmedKey = key.trim();
    if (!trimmedKey) {
      throw new Error("Variable key cannot be empty");
    }

    const existingVar = env.variables.find((v) => v.key.toLowerCase() === trimmedKey.toLowerCase());
    const now = new Date().toISOString();

    if (existingVar) {
      existingVar.value = value;
      existingVar.enabled = true;
      if (isSecret !== undefined) existingVar.isSecret = isSecret;
      env.updatedAt = now;
      this.saveToDisk();
      return existingVar;
    }

    const newVar: EnvironmentVariable = {
      id: `var_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
      key: trimmedKey,
      value,
      enabled: true,
      isSecret,
    };
    env.variables.push(newVar);
    env.updatedAt = now;
    this.saveToDisk();
    return newVar;
  }

  public extractVariable(input: ExtractVariableInput): {
    success: boolean;
    key: string;
    value: string;
    path: string;
    environmentId: string;
    extractedValue: string;
    variable: EnvironmentVariable;
  } {
    const targetEnvId = input.environmentId || this.activeId;
    const env = this.environments.get(targetEnvId);
    if (!env) {
      throw new Error(`Target environment '${targetEnvId}' not found`);
    }

    const varName = (input.variableName || input.targetVariable || "").trim();
    if (!varName) {
      throw new Error("Target variable name is required");
    }

    if (!input.jsonPath || !input.jsonPath.trim()) {
      throw new Error("JSON path expression is required (e.g. 'data.token')");
    }

    const extractedRaw = extractJsonValue(input.responseBody, input.jsonPath);
    if (extractedRaw === undefined) {
      throw new Error(`Path '${input.jsonPath}' did not resolve to any value in response payload`);
    }

    const stringValue = typeof extractedRaw === "object" && extractedRaw !== null
      ? JSON.stringify(extractedRaw)
      : String(extractedRaw);

    const savedVar = this.setVariable(targetEnvId, varName, stringValue, input.isSecret ?? false);

    return {
      success: true,
      key: varName,
      value: stringValue,
      path: input.jsonPath.trim(),
      environmentId: targetEnvId,
      extractedValue: stringValue,
      variable: savedVar,
    };
  }
}
