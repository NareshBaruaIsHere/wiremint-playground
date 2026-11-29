import fs from "node:fs";
import path from "node:path";

export type HttpMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE" | "OPTIONS";

export interface KeyValuePair {
  id: string;
  key: string;
  value: string;
  enabled: boolean;
  description?: string;
}

export interface SavedRequest {
  id: string;
  name: string;
  method: HttpMethod;
  url: string;
  params: KeyValuePair[];
  headers: KeyValuePair[];
  body: string;
  authType?: "none" | "bearer" | "basic" | "apikey";
  description?: string;
  createdAt: string;
  updatedAt: string;
}

export interface Collection {
  id: string;
  name: string;
  description?: string;
  requests: SavedRequest[];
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
  method: HttpMethod;
  url: string;
  params?: KeyValuePair[];
  headers?: KeyValuePair[];
  body?: string;
  authType?: "none" | "bearer" | "basic" | "apikey";
  description?: string;
}

const DEFAULT_COLLECTION_SEED: Collection = {
  id: "col_starter_kit",
  name: "Wiremint Starter Kit",
  description: "Pre-configured sample requests for Wiremint mock endpoints",
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
  requests: [
    {
      id: "req_health",
      name: "Get Mock Health Check",
      method: "GET",
      url: "{{baseUrl}}/api/health",
      params: [],
      headers: [
        { id: "h1", key: "Accept", value: "application/json", enabled: true },
      ],
      body: "",
      authType: "none",
      description: "Verify mock engine operational status",
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    },
    {
      id: "req_users_list",
      name: "List Users (Scenario Aware)",
      method: "GET",
      url: "{{baseUrl}}/api/users",
      params: [],
      headers: [
        { id: "h1", key: "Accept", value: "application/json", enabled: true },
      ],
      body: "",
      authType: "none",
      description: "Fetches user directory; responses vary by active scenario",
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    },
    {
      id: "req_create_user",
      name: "Create New User",
      method: "POST",
      url: "{{baseUrl}}/api/users",
      params: [],
      headers: [
        { id: "h1", key: "Content-Type", value: "application/json", enabled: true },
        { id: "h2", key: "Accept", value: "application/json", enabled: true },
      ],
      body: JSON.stringify({ name: "Grace Hopper", role: "pioneer" }, null, 2),
      authType: "none",
      description: "Creates mock user; payload recorded in Request Inspector",
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    },
    {
      id: "req_delayed",
      name: "Test Delayed Execution",
      method: "GET",
      url: "{{baseUrl}}/api/delayed",
      params: [
        { id: "p1", key: "delay", value: "800", enabled: true },
      ],
      headers: [
        { id: "h1", key: "Accept", value: "application/json", enabled: true },
      ],
      body: "",
      authType: "none",
      description: "Simulates processing delay for timeout testing",
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    },
  ],
};

export class CollectionRegistry {
  private collections: Map<string, Collection> = new Map();
  private storageFilePath: string | null = null;

  constructor(storageFilePath?: string) {
    if (storageFilePath) {
      this.storageFilePath = storageFilePath;
      this.loadFromDisk();
    } else {
      this.collections.set(DEFAULT_COLLECTION_SEED.id, { ...DEFAULT_COLLECTION_SEED });
    }
  }

  private loadFromDisk(): void {
    if (!this.storageFilePath) return;

    try {
      if (fs.existsSync(this.storageFilePath)) {
        const raw = fs.readFileSync(this.storageFilePath, "utf8");
        if (raw.trim()) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) {
            for (const item of parsed) {
              if (item && typeof item === "object" && item.id && item.name) {
                this.collections.set(item.id, {
                  ...item,
                  requests: Array.isArray(item.requests) ? item.requests : [],
                });
              }
            }
          }
        }
      } else {
        // Seed initial collection if file doesn't exist
        this.collections.set(DEFAULT_COLLECTION_SEED.id, { ...DEFAULT_COLLECTION_SEED });
        this.saveToDisk();
      }
    } catch (err) {
      console.warn(`[CollectionRegistry] Could not load persisted collections from ${this.storageFilePath}:`, err);
      if (this.collections.size === 0) {
        this.collections.set(DEFAULT_COLLECTION_SEED.id, { ...DEFAULT_COLLECTION_SEED });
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
      const data = JSON.stringify(Array.from(this.collections.values()), null, 2);
      fs.writeFileSync(tempFile, data, "utf8");
      fs.renameSync(tempFile, this.storageFilePath);
    } catch (err) {
      console.error(`[CollectionRegistry] Failed to persist collections to ${this.storageFilePath}:`, err);
    }
  }

  public list(): Collection[] {
    return Array.from(this.collections.values()).sort(
      (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
    );
  }

  public get(id: string): Collection | undefined {
    return this.collections.get(id);
  }

  public create(input: CreateCollectionInput): Collection {
    if (!input || !input.name || !input.name.trim()) {
      throw new Error("Collection name is required");
    }

    const id = `col_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
    const now = new Date().toISOString();

    const newCollection: Collection = {
      id,
      name: input.name.trim(),
      description: input.description?.trim() || "",
      requests: [],
      createdAt: now,
      updatedAt: now,
    };

    this.collections.set(id, newCollection);
    this.saveToDisk();
    return newCollection;
  }

  public update(id: string, input: UpdateCollectionInput): Collection {
    const existing = this.collections.get(id);
    if (!existing) {
      throw new Error(`Collection '${id}' not found`);
    }

    if (input.name !== undefined && !input.name.trim()) {
      throw new Error("Collection name cannot be empty");
    }

    const updated: Collection = {
      ...existing,
      name: input.name !== undefined ? input.name.trim() : existing.name,
      description: input.description !== undefined ? input.description.trim() : existing.description,
      updatedAt: new Date().toISOString(),
    };

    this.collections.set(id, updated);
    this.saveToDisk();
    return updated;
  }

  public delete(id: string): boolean {
    const existed = this.collections.delete(id);
    if (existed) {
      this.saveToDisk();
    }
    return existed;
  }

  public addRequest(collectionId: string, input: SaveRequestInput): SavedRequest {
    const collection = this.collections.get(collectionId);
    if (!collection) {
      throw new Error(`Collection '${collectionId}' not found`);
    }

    if (!input || !input.name || !input.name.trim()) {
      throw new Error("Request name is required");
    }
    if (!input.url || !input.url.trim()) {
      throw new Error("Request URL is required");
    }

    const reqId = `req_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
    const now = new Date().toISOString();

    const newRequest: SavedRequest = {
      id: reqId,
      name: input.name.trim(),
      method: input.method || "GET",
      url: input.url.trim(),
      params: input.params || [],
      headers: input.headers || [],
      body: input.body || "",
      authType: input.authType || "none",
      description: input.description?.trim() || "",
      createdAt: now,
      updatedAt: now,
    };

    collection.requests.push(newRequest);
    collection.updatedAt = now;
    this.saveToDisk();
    return newRequest;
  }

  public updateRequest(
    collectionId: string,
    requestId: string,
    input: Partial<SaveRequestInput>
  ): SavedRequest {
    const collection = this.collections.get(collectionId);
    if (!collection) {
      throw new Error(`Collection '${collectionId}' not found`);
    }

    const reqIndex = collection.requests.findIndex((r) => r.id === requestId);
    if (reqIndex === -1) {
      throw new Error(`Saved request '${requestId}' not found in collection '${collectionId}'`);
    }

    const existing = collection.requests[reqIndex];
    const now = new Date().toISOString();

    const updated: SavedRequest = {
      ...existing,
      name: input.name !== undefined ? input.name.trim() : existing.name,
      method: input.method !== undefined ? input.method : existing.method,
      url: input.url !== undefined ? input.url.trim() : existing.url,
      params: input.params !== undefined ? input.params : existing.params,
      headers: input.headers !== undefined ? input.headers : existing.headers,
      body: input.body !== undefined ? input.body : existing.body,
      authType: input.authType !== undefined ? input.authType : existing.authType,
      description: input.description !== undefined ? input.description.trim() : existing.description,
      updatedAt: now,
    };

    collection.requests[reqIndex] = updated;
    collection.updatedAt = now;
    this.saveToDisk();
    return updated;
  }

  public deleteRequest(collectionId: string, requestId: string): boolean {
    const collection = this.collections.get(collectionId);
    if (!collection) {
      throw new Error(`Collection '${collectionId}' not found`);
    }

    const initialLen = collection.requests.length;
    collection.requests = collection.requests.filter((r) => r.id !== requestId);
    if (collection.requests.length !== initialLen) {
      collection.updatedAt = new Date().toISOString();
      this.saveToDisk();
      return true;
    }
    return false;
  }

  public duplicateRequest(collectionId: string, requestId: string): SavedRequest {
    const collection = this.collections.get(collectionId);
    if (!collection) {
      throw new Error(`Collection '${collectionId}' not found`);
    }

    const existing = collection.requests.find((r) => r.id === requestId);
    if (!existing) {
      throw new Error(`Saved request '${requestId}' not found`);
    }

    const now = new Date().toISOString();
    const duplicated: SavedRequest = {
      ...existing,
      id: `req_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      name: `${existing.name} (Copy)`,
      createdAt: now,
      updatedAt: now,
    };

    collection.requests.push(duplicated);
    collection.updatedAt = now;
    this.saveToDisk();
    return duplicated;
  }
}
