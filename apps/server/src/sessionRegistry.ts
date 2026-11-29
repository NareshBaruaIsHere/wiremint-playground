import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import type { WiremintInstance } from "@nareshbarua/wiremint";
import { createPlaygroundWiremint } from "./wiremint.js";
import { CustomRouteRegistry } from "./customRoutes.js";
import { CollectionRegistry } from "./collections.js";
import { EnvironmentRegistry } from "./environments.js";

const SESSION_ID_REGEX = /^sess_[A-Za-z0-9_-]{16,64}$/;
export const DEFAULT_SESSION_TTL_MS = 30 * 60 * 1000; // 30 minutes
export const DEFAULT_CLEANUP_INTERVAL_MS = 5 * 60 * 1000; // 5 minutes
export const DEFAULT_MAX_SESSIONS = 100;

export class SessionLimitReachedError extends Error {
  constructor(maxSessions: number) {
    super(`Maximum active session limit (${maxSessions}) reached. Please try again later.`);
    this.name = "SessionLimitReachedError";
  }
}

export interface PlaygroundSession {
  id: string;
  createdAt: number;
  lastAccessedAt: number;
  expiresAt: number;
  isLocalDefault: boolean;
  activeRequests: number;
  destroyed: boolean;
  storageDir?: string;
  wiremint: WiremintInstance;
  customRoutes: CustomRouteRegistry;
  collections: CollectionRegistry;
  environments: EnvironmentRegistry;
}

export interface SessionRegistryOptions {
  /** Directory under which per-session persistence folders are created. Empty string disables disk persistence for sessions. */
  sessionsStorageDir?: string;
  /** Storage paths for the local default (single-user dev) session. */
  localRoutesPath?: string;
  localCollectionsPath?: string;
  localEnvironmentsPath?: string;
  /** Allowed CORS origins passed to each session's Wiremint instance. */
  allowedOrigins?: string[];
  /** Session idle TTL in milliseconds (default: 30 minutes). */
  sessionTtlMs?: number;
  /** Interval for sweeping expired sessions in milliseconds (default: 5 minutes). */
  cleanupIntervalMs?: number;
  /** Maximum concurrent active non-local sessions (default: 100). */
  maxSessions?: number;
  /** Encryption key for secret environment variables. */
  envEncryptionKey?: Buffer | string | null;
}

export type SessionLookupResult =
  | { status: "ok"; session: PlaygroundSession }
  | { status: "invalid" }
  | { status: "not_found" }
  | { status: "expired" };

/**
 * Generates a cryptographically secure, URL- and filename-safe session identifier.
 */
export function generateSecureSessionId(): string {
  return `sess_${crypto.randomBytes(24).toString("base64url")}`;
}

/**
 * Validates that a session identifier strictly matches the expected CSPRNG format
 * and contains no path traversal or special characters.
 */
export function isValidSessionId(sessionId: string | undefined | null): sessionId is string {
  if (!sessionId || typeof sessionId !== "string") {
    return false;
  }
  return SESSION_ID_REGEX.test(sessionId);
}

/**
 * Manages isolated PlaygroundSession instances, their lifecycle, TTL expiration, and storage directories.
 */
export class SessionRegistry {
  private sessions: Map<string, PlaygroundSession> = new Map();
  private localDefaultSession: PlaygroundSession | null = null;
  private cleanupTimer: ReturnType<typeof setInterval> | null = null;
  private pendingCleanups: Set<Promise<void>> = new Set();

  private readonly sessionsStorageDir: string | null;
  private readonly localRoutesPath?: string;
  private readonly localCollectionsPath?: string;
  private readonly localEnvironmentsPath?: string;
  private readonly allowedOrigins?: string[];
  private readonly envEncryptionKey?: Buffer | string | null;
  public readonly sessionTtlMs: number;
  public readonly maxSessions: number;

  constructor(options: SessionRegistryOptions = {}) {
    this.sessionsStorageDir =
      options.sessionsStorageDir && options.sessionsStorageDir.trim()
        ? path.resolve(options.sessionsStorageDir)
        : null;
    this.localRoutesPath = options.localRoutesPath;
    this.localCollectionsPath = options.localCollectionsPath;
    this.localEnvironmentsPath = options.localEnvironmentsPath;
    this.allowedOrigins = options.allowedOrigins;
    this.envEncryptionKey = options.envEncryptionKey;
    this.sessionTtlMs =
      options.sessionTtlMs !== undefined && options.sessionTtlMs > 0
        ? options.sessionTtlMs
        : DEFAULT_SESSION_TTL_MS;
    this.maxSessions =
      options.maxSessions !== undefined && options.maxSessions > 0
        ? Math.floor(options.maxSessions)
        : DEFAULT_MAX_SESSIONS;

    const cleanupIntervalMs =
      options.cleanupIntervalMs !== undefined && options.cleanupIntervalMs > 0
        ? options.cleanupIntervalMs
        : DEFAULT_CLEANUP_INTERVAL_MS;

    this.cleanupTimer = setInterval(() => {
      this.cleanupExpiredSessions();
    }, cleanupIntervalMs);

    // Prevent the background sweep timer from keeping the Node.js event loop alive
    if (typeof this.cleanupTimer.unref === "function") {
      this.cleanupTimer.unref();
    }
  }

  /**
   * Resolves and verifies an isolated directory path for a validated session ID.
   */
  private resolveSessionStorageDir(sessionId: string): string | undefined {
    if (!this.sessionsStorageDir) return undefined;
    if (!isValidSessionId(sessionId)) {
      throw new Error("Invalid session identifier");
    }

    const resolved = path.resolve(this.sessionsStorageDir, sessionId);
    const parentPrefix = this.sessionsStorageDir.endsWith(path.sep)
      ? this.sessionsStorageDir
      : this.sessionsStorageDir + path.sep;

    if (!resolved.startsWith(parentPrefix)) {
      throw new Error("Session storage path escapes sessions root");
    }
    return resolved;
  }

  /**
   * Returns (and lazily initializes) the single-user local default session
   * backed by the root data/*.json files.
   */
  public getOrCreateLocalSession(): PlaygroundSession {
    if (!this.localDefaultSession) {
      const now = Date.now();
      const customRoutes = new CustomRouteRegistry(this.localRoutesPath || undefined);
      const collections = new CollectionRegistry(this.localCollectionsPath || undefined);
      const environments = new EnvironmentRegistry(
        this.localEnvironmentsPath || undefined,
        this.envEncryptionKey
      );
      const wiremint = createPlaygroundWiremint(customRoutes, {
        allowedOrigins: this.allowedOrigins,
      });

      this.localDefaultSession = {
        id: "local",
        createdAt: now,
        lastAccessedAt: now,
        expiresAt: Number.POSITIVE_INFINITY,
        isLocalDefault: true,
        activeRequests: 0,
        destroyed: false,
        wiremint,
        customRoutes,
        collections,
        environments,
      };
    } else {
      this.localDefaultSession.lastAccessedAt = Date.now();
    }

    return this.localDefaultSession;
  }

  /**
   * Creates a brand-new, isolated session with its own WiremintInstance and registries.
   */
  public createSession(): PlaygroundSession {
    // Clean expired idle sessions before enforcing the maximum session cap
    this.cleanupExpiredSessions();

    if (this.sessions.size >= this.maxSessions) {
      throw new SessionLimitReachedError(this.maxSessions);
    }

    const sessionId = generateSecureSessionId();
    const now = Date.now();
    const storageDir = this.resolveSessionStorageDir(sessionId);

    if (storageDir && !fs.existsSync(storageDir)) {
      fs.mkdirSync(storageDir, { recursive: true });
    }

    const routesPath = storageDir ? path.join(storageDir, "custom-routes.json") : undefined;
    const collectionsPath = storageDir ? path.join(storageDir, "collections.json") : undefined;
    const envsPath = storageDir ? path.join(storageDir, "environments.json") : undefined;

    const customRoutes = new CustomRouteRegistry(routesPath);
    const collections = new CollectionRegistry(collectionsPath);
    const environments = new EnvironmentRegistry(envsPath, this.envEncryptionKey);
    const wiremint = createPlaygroundWiremint(customRoutes, {
      allowedOrigins: this.allowedOrigins,
    });

    const session: PlaygroundSession = {
      id: sessionId,
      createdAt: now,
      lastAccessedAt: now,
      expiresAt: now + this.sessionTtlMs,
      isLocalDefault: false,
      activeRequests: 0,
      destroyed: false,
      storageDir,
      wiremint,
      customRoutes,
      collections,
      environments,
    };

    this.sessions.set(sessionId, session);
    return session;
  }

  public enterRequest(session: PlaygroundSession): void {
    session.activeRequests += 1;
  }

  public exitRequest(session: PlaygroundSession): void {
    session.activeRequests = Math.max(0, session.activeRequests - 1);
    if (
      !session.isLocalDefault &&
      !session.destroyed &&
      session.activeRequests === 0 &&
      Date.now() > session.expiresAt
    ) {
      this.destroySession(session.id);
    }
  }

  /**
   * Retrieves an active session by ID, enforcing format validation and TTL expiration.
   * Expired sessions are destroyed immediately (when idle) and never silently recreated.
   */
  public getSession(sessionId: string): SessionLookupResult {
    if (!isValidSessionId(sessionId)) {
      return { status: "invalid" };
    }

    const session = this.sessions.get(sessionId);
    if (!session || session.destroyed) {
      return { status: "not_found" };
    }

    const now = Date.now();
    if (now > session.expiresAt) {
      if (session.activeRequests === 0) {
        this.destroySession(sessionId);
      }
      return { status: "expired" };
    }

    session.lastAccessedAt = now;
    session.expiresAt = now + this.sessionTtlMs;
    return { status: "ok", session };
  }

  /**
   * Removes a session from memory, closes its persistence stores to prevent
   * racing writes, awaits pending writes, and deletes its isolated session storage directory.
   */
  public destroySessionAsync(sessionId: string): Promise<boolean> {
    if (!isValidSessionId(sessionId)) {
      return Promise.resolve(false);
    }

    const existing = this.sessions.get(sessionId);
    const deleted = this.sessions.delete(sessionId);

    if (existing) {
      existing.destroyed = true;
      existing.customRoutes.closePersistence();
      existing.collections.closePersistence();
      existing.environments.closePersistence();
    }

    const dirToClean = existing?.storageDir ?? this.resolveSessionStorageDir(sessionId);
    const cleanupTask = (async () => {
      if (existing) {
        await Promise.allSettled([
          existing.customRoutes.flushWrites(),
          existing.collections.flushWrites(),
          existing.environments.flushWrites(),
        ]);
      }

      if (dirToClean && fs.existsSync(dirToClean)) {
        try {
          await fs.promises.rm(dirToClean, { recursive: true, force: true });
        } catch (err) {
          console.warn(`[SessionRegistry] Failed to remove session directory ${dirToClean}:`, err);
        }
      }
    })();

    this.pendingCleanups.add(cleanupTask);
    cleanupTask.finally(() => {
      this.pendingCleanups.delete(cleanupTask);
    });

    return cleanupTask.then(() => deleted);
  }

  public destroySession(sessionId: string): boolean {
    if (!isValidSessionId(sessionId)) {
      return false;
    }
    const existed = this.sessions.has(sessionId);
    void this.destroySessionAsync(sessionId);
    return existed;
  }

  public async flushPendingCleanups(): Promise<void> {
    if (this.pendingCleanups.size === 0) return;
    await Promise.allSettled(Array.from(this.pendingCleanups));
  }

  /**
   * Sweeps all expired idle sessions and cleans up their resources.
   * Skips sessions with active in-flight requests to avoid cleanup/request races.
   */
  public cleanupExpiredSessions(): number {
    const now = Date.now();
    let removed = 0;

    for (const [sessionId, session] of this.sessions.entries()) {
      if (now > session.expiresAt && session.activeRequests === 0) {
        this.destroySession(sessionId);
        removed++;
      }
    }

    return removed;
  }

  public count(): number {
    return this.sessions.size;
  }

  public dispose(): void {
    if (this.cleanupTimer) {
      clearInterval(this.cleanupTimer);
      this.cleanupTimer = null;
    }
    this.sessions.clear();
  }
}
