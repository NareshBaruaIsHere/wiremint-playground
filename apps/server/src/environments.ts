import fs from "node:fs";
import { AtomicFileStore } from "./persistence.js";
import {
  SECRET_MASK,
  MissingEncryptionKeyError,
  deriveEncryptionKey,
  encryptSecret,
  decryptSecret,
  isEncryptedSecret,
} from "./cipher.js";

export { SECRET_MASK, MissingEncryptionKeyError } from "./cipher.js";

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
  private encryptionKey: Buffer | null = null;
  private store: AtomicFileStore;

  constructor(storageFilePath?: string, encryptionKey?: Buffer | string | null) {
    this.store = new AtomicFileStore(storageFilePath);
    if (encryptionKey === null) {
      this.encryptionKey = null;
    } else if (Buffer.isBuffer(encryptionKey)) {
      this.encryptionKey = encryptionKey;
    } else if (typeof encryptionKey === "string") {
      this.encryptionKey = deriveEncryptionKey(encryptionKey);
    } else if (process.env.ENV_ENCRYPTION_KEY && process.env.ENV_ENCRYPTION_KEY.trim()) {
      this.encryptionKey = deriveEncryptionKey(process.env.ENV_ENCRYPTION_KEY);
    } else {
      this.encryptionKey = null;
    }

    if (storageFilePath) {
      this.storageFilePath = storageFilePath;
      this.loadFromDisk();
    } else {
      for (const env of DEFAULT_ENVIRONMENTS_SEED) {
        this.environments.set(env.id, structuredClone(env));
      }
    }
  }

  private normalizeVariables(
    variables?: any[],
    existingVariables: EnvironmentVariable[] = []
  ): EnvironmentVariable[] {
    if (!Array.isArray(variables)) return [];
    return variables.map((v, idx) => {
      const id =
        v && typeof v.id === "string" && v.id.trim() && !v.id.startsWith("tmp_")
          ? v.id.trim()
          : `var_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}_${idx}`;
      const key = typeof v?.key === "string" ? v.key.trim() : "";
      const isSecret = Boolean(v?.isSecret);
      let value = v?.value !== undefined && v?.value !== null ? String(v.value) : "";

      if (isSecret) {
        if (value === SECRET_MASK) {
          // Preserve existing stored secret without overwriting with mask placeholder
          const existing = existingVariables.find(
            (ev) => (id && ev.id === id) || (key && ev.key.toLowerCase() === key.toLowerCase())
          );
          value = existing && existing.isSecret ? existing.value : "";
        } else if (value.length > 0 && !isEncryptedSecret(value)) {
          value = encryptSecret(value, this.encryptionKey);
        }
      }

      return {
        id,
        key,
        value,
        enabled: v?.enabled !== false,
        isSecret,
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
                const rawVars = Array.isArray(item.variables) ? item.variables : [];
                const normalizedVars: EnvironmentVariable[] = rawVars.map((v: any, idx: number) => ({
                  id:
                    v && typeof v.id === "string" && v.id.trim() && !v.id.startsWith("tmp_")
                      ? v.id.trim()
                      : `var_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}_${idx}`,
                  key: typeof v?.key === "string" ? v.key.trim() : "",
                  value: v?.value !== undefined && v?.value !== null ? String(v.value) : "",
                  enabled: v?.enabled !== false,
                  isSecret: Boolean(v?.isSecret),
                  description: typeof v?.description === "string" ? v.description : undefined,
                }));
                this.environments.set(item.id, {
                  ...item,
                  variables: normalizedVars,
                });
              }
            }
            if (parsed.activeId && this.environments.has(parsed.activeId)) {
              this.activeId = parsed.activeId;
            }
          }
        }

        // Automatically migrate any legacy plaintext secrets if encryption key is available
        if (this.encryptionKey) {
          this.migratePlaintextSecrets();
        }
      } else {
        // Seed initial environments
        for (const env of DEFAULT_ENVIRONMENTS_SEED) {
          this.environments.set(env.id, structuredClone(env));
        }
        this.activeId = "env_local";
        this.store.writeSync(() =>
          JSON.stringify(
            {
              activeId: this.activeId,
              environments: Array.from(this.environments.values()),
            },
            null,
            2
          )
        );
      }
    } catch (err) {
      console.warn(`[EnvironmentRegistry] Could not load persisted environments from ${this.storageFilePath}:`, err);
      if (this.environments.size === 0) {
        for (const env of DEFAULT_ENVIRONMENTS_SEED) {
          this.environments.set(env.id, structuredClone(env));
        }
      }
    }
  }

  /**
   * Idempotently encrypts any plaintext secret variables (isSecret: true) in memory and on disk.
   * Creates a .bak backup of the existing persistence file before writing if not already backed up.
   */
  public migratePlaintextSecrets(): { migratedCount: number; backupPath?: string } {
    let needsMigration = false;
    for (const env of this.environments.values()) {
      for (const v of env.variables) {
        if (v.isSecret && v.value && !isEncryptedSecret(v.value) && v.value !== SECRET_MASK) {
          needsMigration = true;
          break;
        }
      }
      if (needsMigration) break;
    }

    if (!needsMigration) {
      return { migratedCount: 0 };
    }

    if (!this.encryptionKey) {
      throw new MissingEncryptionKeyError(
        "Cannot migrate plaintext secrets without ENV_ENCRYPTION_KEY."
      );
    }

    let backupPath: string | undefined;
    if (this.storageFilePath && fs.existsSync(this.storageFilePath)) {
      const candidateBackup = `${this.storageFilePath}.bak`;
      if (!fs.existsSync(candidateBackup)) {
        fs.copyFileSync(this.storageFilePath, candidateBackup);
      }
      backupPath = candidateBackup;
    }

    let migratedCount = 0;
    for (const env of this.environments.values()) {
      for (const v of env.variables) {
        if (v.isSecret && v.value && !isEncryptedSecret(v.value) && v.value !== SECRET_MASK) {
          v.value = encryptSecret(v.value, this.encryptionKey);
          migratedCount++;
        }
      }
    }

    if (migratedCount > 0) {
      this.store.writeSync(() =>
        JSON.stringify(
          {
            activeId: this.activeId,
            environments: Array.from(this.environments.values()),
          },
          null,
          2
        )
      );
    }

    return { migratedCount, backupPath };
  }

  private saveToDisk(): void {
    this.store.enqueueWrite(() =>
      JSON.stringify(
        {
          activeId: this.activeId,
          environments: Array.from(this.environments.values()),
        },
        null,
        2
      )
    );
  }

  public flushWrites(): Promise<void> {
    return this.store.flush();
  }

  public closePersistence(): void {
    this.store.markClosed();
  }

  public maskEnvironment(env: Environment): Environment {
    return {
      ...env,
      variables: env.variables.map((v) => ({
        ...v,
        value: v.isSecret && v.value ? SECRET_MASK : v.value,
      })),
    };
  }

  public list(): Environment[] {
    return Array.from(this.environments.values());
  }

  public listMasked(): Environment[] {
    return this.list().map((e) => this.maskEnvironment(e));
  }

  public get(id: string): Environment | undefined {
    return this.environments.get(id);
  }

  public getMasked(id: string): Environment | undefined {
    const env = this.environments.get(id);
    return env ? this.maskEnvironment(env) : undefined;
  }

  public getActiveId(): string {
    return this.activeId;
  }

  public getActive(): Environment {
    return this.environments.get(this.activeId) || this.list()[0] || DEFAULT_ENVIRONMENTS_SEED[0];
  }

  public getActiveMasked(): Environment {
    return this.maskEnvironment(this.getActive());
  }

  public setActiveId(id: string): Environment {
    if (!this.environments.has(id)) {
      throw new Error(`Environment '${id}' not found`);
    }
    this.activeId = id;
    this.saveToDisk();
    return this.getActive();
  }

  /**
   * Returns a resolved variables map with secret values decrypted in-memory.
   * Fails closed if a secret exists but the encryption key is unavailable or ciphertext is tampered.
   */
  public getVariablesMap(envId?: string): Record<string, string> {
    const env = envId ? this.environments.get(envId) : this.getActive();
    if (!env) return {};

    const map: Record<string, string> = {};
    for (const v of env.variables) {
      if (v.enabled && v.key.trim()) {
        if (v.isSecret && v.value) {
          if (isEncryptedSecret(v.value)) {
            map[v.key.trim()] = decryptSecret(v.value, this.encryptionKey);
          } else {
            // Unencrypted legacy secret in storage when key is missing: fail safely
            if (!this.encryptionKey) {
              throw new MissingEncryptionKeyError(
                "ENV_ENCRYPTION_KEY is required to read secret variables."
              );
            }
            map[v.key.trim()] = v.value;
          }
        } else {
          map[v.key.trim()] = v.value;
        }
      }
    }
    return map;
  }

  /**
   * Returns a variables map safe for API responses where secret values are masked.
   */
  public getVariablesMapMasked(envId?: string): Record<string, string> {
    const env = envId ? this.environments.get(envId) : this.getActive();
    if (!env) return {};

    const map: Record<string, string> = {};
    for (const v of env.variables) {
      if (v.enabled && v.key.trim()) {
        map[v.key.trim()] = v.isSecret && v.value ? SECRET_MASK : v.value;
      }
    }
    return map;
  }

  /**
   * Collects all decrypted secret values across environments for server-side log/inspector scrubbing.
   */
  public getSecretValues(): string[] {
    const secrets: string[] = [];
    for (const env of this.environments.values()) {
      for (const v of env.variables) {
        if (v.isSecret && v.value) {
          if (isEncryptedSecret(v.value)) {
            if (this.encryptionKey) {
              try {
                secrets.push(decryptSecret(v.value, this.encryptionKey));
              } catch {
                // ignore tampered/unreadable secret during scrubbing
              }
            }
          } else if (v.value !== SECRET_MASK) {
            secrets.push(v.value);
          }
        }
      }
    }
    return secrets;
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
      variables:
        input.variables !== undefined
          ? this.normalizeVariables(input.variables, existing.variables)
          : existing.variables,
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

    let storedValue = value;
    if (isSecret) {
      if (storedValue === SECRET_MASK && existingVar?.isSecret) {
        storedValue = existingVar.value;
      } else if (storedValue.length > 0 && !isEncryptedSecret(storedValue)) {
        storedValue = encryptSecret(storedValue, this.encryptionKey);
      }
    }

    if (existingVar) {
      existingVar.value = storedValue;
      existingVar.enabled = true;
      if (isSecret !== undefined) existingVar.isSecret = isSecret;
      env.updatedAt = now;
      this.saveToDisk();
      return {
        ...existingVar,
        value: existingVar.isSecret && existingVar.value ? SECRET_MASK : existingVar.value,
      };
    }

    const newVar: EnvironmentVariable = {
      id: `var_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
      key: trimmedKey,
      value: storedValue,
      enabled: true,
      isSecret,
    };
    env.variables.push(newVar);
    env.updatedAt = now;
    this.saveToDisk();
    return {
      ...newVar,
      value: newVar.isSecret && newVar.value ? SECRET_MASK : newVar.value,
    };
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

    const isSecret = input.isSecret ?? false;
    const savedVar = this.setVariable(targetEnvId, varName, stringValue, isSecret);
    const responseValue = isSecret && stringValue ? SECRET_MASK : stringValue;

    return {
      success: true,
      key: varName,
      value: responseValue,
      path: input.jsonPath.trim(),
      environmentId: targetEnvId,
      extractedValue: responseValue,
      variable: savedVar,
    };
  }
}
