import React, { useState } from "react";
import { Bookmark, X, AlertTriangle, Loader2 } from "lucide-react";
import type { RequestConfig, Collection, SaveRequestInput } from "../../types/playground.js";

interface SaveRequestModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentRequest: RequestConfig;
  collections: Collection[];
  onSaveToCollection: (collectionId: string, reqInput: SaveRequestInput) => Promise<void>;
  onCreateCollectionAndSave: (newColName: string, reqInput: SaveRequestInput) => Promise<void>;
}

export const SaveRequestModal: React.FC<SaveRequestModalProps> = ({
  isOpen,
  onClose,
  currentRequest,
  collections,
  onSaveToCollection,
  onCreateCollectionAndSave,
}) => {
  const [name, setName] = useState(() => {
    try {
      const urlObj = new URL(currentRequest.url);
      return `${currentRequest.method} ${urlObj.pathname}`;
    } catch {
      return `${currentRequest.method} ${currentRequest.url || "New Request"}`;
    }
  });
  const [description, setDescription] = useState("");
  const [selectedCollectionId, setSelectedCollectionId] = useState<string>(() => {
    return collections[0]?.id || "__new__";
  });
  const [newCollectionName, setNewCollectionName] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError("Request name is required");
      return;
    }

    const payload: SaveRequestInput = {
      name: name.trim(),
      description: description.trim() || undefined,
      method: currentRequest.method,
      url: currentRequest.url,
      params: currentRequest.params,
      headers: currentRequest.headers,
      body: currentRequest.body,
      authType: currentRequest.authType,
    };

    setIsSaving(true);
    setError(null);

    try {
      if (selectedCollectionId === "__new__") {
        if (!newCollectionName.trim()) {
          setError("New collection name is required");
          setIsSaving(false);
          return;
        }
        await onCreateCollectionAndSave(newCollectionName.trim(), payload);
      } else {
        await onSaveToCollection(selectedCollectionId, payload);
      }
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setIsSaving(false);
    }
  };

  const methodClass = `badge badge-method-${currentRequest.method.toLowerCase()}`;

  return (
    <div
      style={{
        position: "fixed",
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        backgroundColor: "rgba(0, 0, 0, 0.75)",
        backdropFilter: "blur(4px)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        zIndex: 1000,
        padding: 20,
      }}
    >
      <div
        style={{
          width: "100%",
          maxWidth: 500,
          backgroundColor: "var(--bg-surface)",
          border: "1px solid var(--border-subtle)",
          borderRadius: 12,
          boxShadow: "0 20px 40px rgba(0, 0, 0, 0.5)",
          display: "flex",
          flexDirection: "column",
          overflow: "hidden",
        }}
      >
        {/* Header */}
        <div
          style={{
            padding: "16px 20px",
            borderBottom: "1px solid var(--border-subtle)",
            backgroundColor: "var(--bg-panel)",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <div
              style={{
                width: 32,
                height: 32,
                borderRadius: 6,
                backgroundColor: "rgba(16, 185, 129, 0.12)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                color: "var(--accent-teal)",
              }}
            >
              <Bookmark size={16} />
            </div>
            <div>
              <h3 style={{ fontSize: 14, fontWeight: 700, color: "var(--text-primary)", margin: 0 }}>
                Save Request
              </h3>
              <p style={{ fontSize: 11, color: "var(--text-muted)", margin: 0 }}>
                Store request in a collection for quick reuse
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            style={{
              padding: 4,
              color: "var(--text-muted)",
              background: "transparent",
              border: "none",
              borderRadius: 4,
              display: "flex",
              alignItems: "center",
              cursor: "pointer",
            }}
          >
            <X size={16} />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} style={{ padding: 20, display: "flex", flexDirection: "column", gap: 14 }}>
          {error && (
            <div
              style={{
                padding: "8px 12px",
                backgroundColor: "rgba(244, 63, 94, 0.12)",
                border: "1px solid rgba(244, 63, 94, 0.3)",
                borderRadius: 6,
                fontSize: 12,
                color: "var(--status-error)",
                display: "flex",
                alignItems: "center",
                gap: 8,
              }}
            >
              <AlertTriangle size={14} style={{ flexShrink: 0 }} />
              <span>{error}</span>
            </div>
          )}

          {/* Current Request Preview Badge */}
          <div
            style={{
              padding: "8px 12px",
              backgroundColor: "var(--bg-input)",
              border: "1px solid var(--border-subtle)",
              borderRadius: 6,
              display: "flex",
              alignItems: "center",
              gap: 8,
              fontSize: 12,
              fontFamily: "var(--font-mono)",
            }}
          >
            <span className={methodClass}>{currentRequest.method}</span>
            <span style={{ color: "var(--text-secondary)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
              {currentRequest.url || "/"}
            </span>
          </div>

          {/* Request Name */}
          <div>
            <label style={{ display: "block", fontSize: 11, fontWeight: 600, color: "var(--text-secondary)", marginBottom: 4 }}>
              Request Name <span style={{ color: "var(--status-error)" }}>*</span>
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Fetch Users List"
              required
              style={{
                width: "100%",
                padding: "8px 12px",
                backgroundColor: "var(--bg-input)",
                border: "1px solid var(--border-subtle)",
                borderRadius: 6,
                color: "var(--text-primary)",
                fontSize: 12,
                outline: "none",
              }}
            />
          </div>

          {/* Collection Select */}
          <div>
            <label style={{ display: "block", fontSize: 11, fontWeight: 600, color: "var(--text-secondary)", marginBottom: 4 }}>
              Select Collection
            </label>
            <select
              value={selectedCollectionId}
              onChange={(e) => setSelectedCollectionId(e.target.value)}
              style={{
                width: "100%",
                padding: "8px 12px",
                backgroundColor: "var(--bg-input)",
                border: "1px solid var(--border-subtle)",
                borderRadius: 6,
                color: "var(--text-primary)",
                fontSize: 12,
                outline: "none",
                cursor: "pointer",
              }}
            >
              {collections.map((col) => (
                <option key={col.id} value={col.id} style={{ backgroundColor: "#131b2e" }}>
                  {col.name} ({col.requests.length} requests)
                </option>
              ))}
              <option value="__new__" style={{ backgroundColor: "#131b2e" }}>+ Create New Collection...</option>
            </select>
          </div>

          {/* New Collection Name (conditional) */}
          {selectedCollectionId === "__new__" && (
            <div
              style={{
                padding: "10px 14px",
                backgroundColor: "var(--bg-panel)",
                border: "1px dashed var(--border-medium)",
                borderRadius: 6,
                display: "flex",
                flexDirection: "column",
                gap: 6,
              }}
            >
              <label style={{ fontSize: 11, fontWeight: 600, color: "var(--accent-teal)" }}>
                New Collection Name <span style={{ color: "var(--status-error)" }}>*</span>
              </label>
              <input
                type="text"
                value={newCollectionName}
                onChange={(e) => setNewCollectionName(e.target.value)}
                placeholder="e.g. Auth & Security API"
                autoFocus
                style={{
                  width: "100%",
                  padding: "7px 10px",
                  backgroundColor: "var(--bg-input)",
                  border: "1px solid var(--border-subtle)",
                  borderRadius: 4,
                  color: "var(--text-primary)",
                  fontSize: 12,
                  outline: "none",
                }}
              />
            </div>
          )}

          {/* Description */}
          <div>
            <label style={{ display: "block", fontSize: 11, fontWeight: 600, color: "var(--text-muted)", marginBottom: 4 }}>
              Description (optional)
            </label>
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Add optional notes about this request..."
              rows={2}
              style={{
                width: "100%",
                padding: "8px 12px",
                backgroundColor: "var(--bg-input)",
                border: "1px solid var(--border-subtle)",
                borderRadius: 6,
                color: "var(--text-secondary)",
                fontSize: 12,
                outline: "none",
                resize: "vertical",
              }}
            />
          </div>

          {/* Actions */}
          <div style={{ display: "flex", alignItems: "center", justifyContent: "flex-end", gap: 10, paddingTop: 6 }}>
            <button
              type="button"
              onClick={onClose}
              disabled={isSaving}
              style={{
                padding: "7px 14px",
                fontSize: 12,
                color: "var(--text-muted)",
                background: "transparent",
                border: "none",
                borderRadius: 6,
                cursor: "pointer",
              }}
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSaving}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 6,
                padding: "7px 16px",
                fontSize: 12,
                fontWeight: 600,
                color: "#ffffff",
                backgroundColor: "var(--accent-teal)",
                border: "none",
                borderRadius: 6,
                cursor: isSaving ? "not-allowed" : "pointer",
                boxShadow: "0 2px 8px var(--accent-teal-glow)",
                opacity: isSaving ? 0.7 : 1,
              }}
            >
              {isSaving ? (
                <>
                  <Loader2 size={13} style={{ animation: "spin 1s linear infinite" }} />
                  <span>Saving...</span>
                </>
              ) : (
                <span>Save to Collection</span>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
