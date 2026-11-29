import fs from "node:fs";
import path from "node:path";
import { interpolateValue } from "@nareshbarua/wiremint/config";

export type CustomRouteMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

export interface CustomRoute {
  id: string;
  name: string;
  method: CustomRouteMethod;
  path: string; // normalized path relative to basePath (e.g. "/products", "/products/:id")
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
  method: CustomRouteMethod;
  path: string;
  statusCode?: number;
  headers?: Record<string, string>;
  body?: unknown;
  delayMs?: number;
  enabled?: boolean;
}

export interface UpdateCustomRouteInput {
  name?: string;
  method?: CustomRouteMethod;
  path?: string;
  statusCode?: number;
  headers?: Record<string, string>;
  body?: unknown;
  delayMs?: number;
  enabled?: boolean;
}

export interface MatchedCustomRoute {
  route: CustomRoute;
  params: Record<string, string>;
}

export const RESERVED_STATIC_PATHS = new Set(["/health", "/users", "/delayed"]);

export function normalizeRoutePath(rawPath: string): string {
  if (!rawPath || typeof rawPath !== "string") {
    throw new Error("Path must be a non-empty string");
  }

  let cleaned = rawPath.trim();
  if (!cleaned.startsWith("/")) {
    cleaned = "/" + cleaned;
  }

  // If path starts with /api/, strip /api so path is relative to Wiremint's basePath ("/api")
  if (cleaned.startsWith("/api/")) {
    cleaned = cleaned.slice(4);
  } else if (cleaned === "/api") {
    cleaned = "/";
  }

  // Remove multiple consecutive slashes and trailing slash (except root '/')
  const segments = cleaned.split("/").filter(Boolean);

  // Path traversal guard
  for (const seg of segments) {
    if (seg === ".." || seg === ".") {
      throw new Error("Path traversal tokens (.. or .) are forbidden in route paths");
    }
  }

  return "/" + segments.join("/");
}

export function matchPath(pattern: string, actualPath: string): Record<string, string> | null {
  const patternSegments = pattern.split("/").filter(Boolean);
  const actualSegments = actualPath.split("/").filter(Boolean);

  if (patternSegments.length !== actualSegments.length) {
    return null;
  }

  const params: Record<string, string> = {};

  for (let i = 0; i < patternSegments.length; i++) {
    const pSeg = patternSegments[i];
    const aSeg = actualSegments[i];

    if (pSeg.startsWith(":")) {
      const paramName = pSeg.slice(1);
      try {
        params[paramName] = decodeURIComponent(aSeg);
      } catch {
        return null;
      }
    } else if (pSeg !== aSeg) {
      return null;
    }
  }

  return params;
}

export class CustomRouteRegistry {
  private routes: Map<string, CustomRoute> = new Map();
  private storageFilePath: string | null = null;

  constructor(storageFilePath?: string) {
    if (storageFilePath) {
      this.storageFilePath = storageFilePath;
      this.loadFromDisk();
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
              if (item && typeof item === "object" && item.id && item.method && item.path) {
                this.routes.set(item.id, item);
              }
            }
          }
        }
      }
    } catch (err) {
      console.warn(`[CustomRouteRegistry] Could not load persisted routes from ${this.storageFilePath}:`, err);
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
      const data = JSON.stringify(Array.from(this.routes.values()), null, 2);
      fs.writeFileSync(tempFile, data, "utf8");
      fs.renameSync(tempFile, this.storageFilePath);
    } catch (err) {
      console.error(`[CustomRouteRegistry] Failed to persist routes to ${this.storageFilePath}:`, err);
    }
  }

  public list(): CustomRoute[] {
    return Array.from(this.routes.values()).sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
  }

  public get(id: string): CustomRoute | undefined {
    return this.routes.get(id);
  }

  public match(method: string, requestPath: string): MatchedCustomRoute | null {
    const normalizedReqPath = normalizeRoutePath(requestPath);
    const upperMethod = method.toUpperCase();

    for (const route of this.routes.values()) {
      if (route.method !== upperMethod) continue;
      const params = matchPath(route.path, normalizedReqPath);
      if (params !== null) {
        return { route, params };
      }
    }

    return null;
  }

  public create(input: CreateCustomRouteInput): CustomRoute {
    this.validateInput(input);

    const normalizedPath = normalizeRoutePath(input.path);
    const method = input.method.toUpperCase() as CustomRouteMethod;

    // Check collision with built-in endpoints
    if (RESERVED_STATIC_PATHS.has(normalizedPath)) {
      throw new Error(`Path '/api${normalizedPath}' is reserved by built-in system routes.`);
    }

    // Check collision with existing custom routes
    const existing = Array.from(this.routes.values()).find(
      (r) => r.method === method && r.path === normalizedPath
    );
    if (existing) {
      throw new Error(`A route for '${method} /api${normalizedPath}' is already registered (Route: "${existing.name}").`);
    }

    const id = `route_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
    const now = new Date().toISOString();

    const newRoute: CustomRoute = {
      id,
      name: input.name.trim(),
      method,
      path: normalizedPath,
      statusCode: input.statusCode ?? 200,
      headers: input.headers ?? { "Content-Type": "application/json" },
      body: input.body ?? { message: "Mock response generated by Wiremint Playground" },
      delayMs: Math.max(0, Math.min(10000, Number(input.delayMs || 0))),
      enabled: input.enabled ?? true,
      createdAt: now,
      updatedAt: now,
    };

    this.routes.set(id, newRoute);
    this.saveToDisk();
    return newRoute;
  }

  public update(id: string, input: UpdateCustomRouteInput): CustomRoute {
    const existing = this.routes.get(id);
    if (!existing) {
      throw new Error(`Custom route '${id}' not found.`);
    }

    const updatedMethod = (input.method ? input.method.toUpperCase() : existing.method) as CustomRouteMethod;
    const updatedPath = input.path ? normalizeRoutePath(input.path) : existing.path;

    if (RESERVED_STATIC_PATHS.has(updatedPath)) {
      throw new Error(`Path '/api${updatedPath}' is reserved by built-in system routes.`);
    }

    // Check collision with other routes
    const collision = Array.from(this.routes.values()).find(
      (r) => r.id !== id && r.method === updatedMethod && r.path === updatedPath
    );
    if (collision) {
      throw new Error(`A route for '${updatedMethod} /api${updatedPath}' is already registered (Route: "${collision.name}").`);
    }

    if (input.statusCode !== undefined) {
      if (!Number.isInteger(input.statusCode) || input.statusCode < 100 || input.statusCode > 599) {
        throw new Error("Invalid HTTP status code. Must be an integer between 100 and 599.");
      }
    }

    if (input.name !== undefined && !input.name.trim()) {
      throw new Error("Route name cannot be empty.");
    }

    if (input.delayMs !== undefined) {
      if (
        typeof input.delayMs !== "number" ||
        Number.isNaN(input.delayMs) ||
        input.delayMs < 0 ||
        input.delayMs > 10000
      ) {
        throw new Error("Delay must be a number between 0 and 10000 ms.");
      }
    }

    const updated: CustomRoute = {
      ...existing,
      name: input.name !== undefined ? input.name.trim() : existing.name,
      method: updatedMethod,
      path: updatedPath,
      statusCode: input.statusCode !== undefined ? input.statusCode : existing.statusCode,
      headers: input.headers !== undefined ? input.headers : existing.headers,
      body: input.body !== undefined ? input.body : existing.body,
      delayMs: input.delayMs !== undefined ? input.delayMs : existing.delayMs,
      enabled: input.enabled !== undefined ? Boolean(input.enabled) : existing.enabled,
      updatedAt: new Date().toISOString(),
    };

    this.routes.set(id, updated);
    this.saveToDisk();
    return updated;
  }

  public delete(id: string): boolean {
    const existed = this.routes.delete(id);
    if (existed) {
      this.saveToDisk();
    }
    return existed;
  }

  public clear(): void {
    this.routes.clear();
    this.saveToDisk();
  }

  private validateInput(input: CreateCustomRouteInput): void {
    if (!input || typeof input !== "object") {
      throw new Error("Invalid route payload");
    }

    if (!input.name || typeof input.name !== "string" || !input.name.trim()) {
      throw new Error("Route name is required and must be non-empty");
    }

    const validMethods = ["GET", "POST", "PUT", "PATCH", "DELETE"];
    if (!input.method || !validMethods.includes(input.method.toUpperCase())) {
      throw new Error(`Invalid HTTP method '${input.method}'. Allowed: ${validMethods.join(", ")}`);
    }

    if (!input.path || typeof input.path !== "string" || !input.path.trim()) {
      throw new Error("Route path is required");
    }

    if (input.statusCode !== undefined) {
      if (!Number.isInteger(input.statusCode) || input.statusCode < 100 || input.statusCode > 599) {
        throw new Error("Invalid HTTP status code. Must be an integer between 100 and 599.");
      }
    }

    if (input.headers !== undefined && (typeof input.headers !== "object" || input.headers === null)) {
      throw new Error("Headers must be an object of key-value string pairs.");
    }

    if (input.delayMs !== undefined) {
      if (
        typeof input.delayMs !== "number" ||
        Number.isNaN(input.delayMs) ||
        input.delayMs < 0 ||
        input.delayMs > 10000
      ) {
        throw new Error("Delay must be a number between 0 and 10000 ms.");
      }
    }
  }
}
