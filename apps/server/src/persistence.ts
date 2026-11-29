import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

/**
 * Per-registry asynchronous serialized persistence helper.
 * - Guarantees sequential, non-overlapping writes without a global lock across sessions.
 * - Uses unique temp filenames + atomic rename to prevent partial/corrupted JSON files.
 * - Cleans up orphan temp files on write failure so existing valid files remain intact.
 * - Supports markClosed() to prevent writes from racing with session directory deletion.
 */
export class AtomicFileStore {
  private readonly filePath: string | null;
  private writeQueue: Promise<void> = Promise.resolve();
  private closed = false;
  private lastError: Error | null = null;

  constructor(filePath?: string) {
    this.filePath = filePath && filePath.trim() ? filePath : null;
  }

  public get path(): string | null {
    return this.filePath;
  }

  public getLastError(): Error | null {
    return this.lastError;
  }

  public markClosed(): void {
    this.closed = true;
  }

  public isClosed(): boolean {
    return this.closed;
  }

  private createTempPath(): string {
    const nonce = crypto.randomBytes(6).toString("hex");
    return `${this.filePath}.tmp.${process.pid}.${nonce}`;
  }

  /**
   * Synchronous atomic write for deterministic initial seeding on startup.
   */
  public writeSync(serialize: () => string): void {
    if (!this.filePath || this.closed) return;

    const tempFile = this.createTempPath();
    try {
      const dir = path.dirname(this.filePath);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      const data = serialize();
      fs.writeFileSync(tempFile, data, "utf8");
      fs.renameSync(tempFile, this.filePath);
      this.lastError = null;
    } catch (err) {
      this.lastError = err instanceof Error ? err : new Error(String(err));
      try {
        if (fs.existsSync(tempFile)) {
          fs.unlinkSync(tempFile);
        }
      } catch {
        // ignore temp cleanup failure
      }
      console.error(`[AtomicFileStore] Sync write failed for ${this.filePath}:`, err);
    }
  }

  /**
   * Enqueues an asynchronous atomic write that serializes the latest state when executed.
   */
  public enqueueWrite(serialize: () => string): Promise<void> {
    if (!this.filePath || this.closed) {
      return Promise.resolve();
    }

    const next = this.writeQueue.then(async () => {
      if (!this.filePath || this.closed) return;

      const tempFile = this.createTempPath();
      try {
        const dir = path.dirname(this.filePath);
        if (!fs.existsSync(dir)) {
          await fs.promises.mkdir(dir, { recursive: true });
        }
        if (this.closed) return;
        const data = serialize();
        await fs.promises.writeFile(tempFile, data, "utf8");
        if (this.closed) {
          // Session was destroyed while writing; abort rename and clean temp file
          await fs.promises.unlink(tempFile).catch(() => {});
          return;
        }
        await fs.promises.rename(tempFile, this.filePath);
        this.lastError = null;
      } catch (err) {
        this.lastError = err instanceof Error ? err : new Error(String(err));
        await fs.promises.unlink(tempFile).catch(() => {});
        console.error(`[AtomicFileStore] Async write failed for ${this.filePath}:`, err);
      }
    });

    this.writeQueue = next.catch(() => {});
    return next;
  }

  /**
   * Waits for all queued writes to settle.
   */
  public flush(): Promise<void> {
    return this.writeQueue;
  }
}
