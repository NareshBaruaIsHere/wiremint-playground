import React, { useState, useMemo } from "react";
import {
  FolderGit2,
  Folder,
  FolderOpen,
  Search,
  Plus,
  Edit2,
  Trash2,
  Copy,
  Play,
  ChevronDown,
  ChevronRight,
  Check,
  X,
  Sparkles,
  ExternalLink,
  Layers,
  ArrowRight,
} from "lucide-react";
import type { Collection, SavedRequest, CreateCollectionInput } from "../../types/playground.js";

interface CollectionsViewProps {
  collections: Collection[];
  onLoadRequest: (request: SavedRequest) => void;
  onCreateCollection: (input: CreateCollectionInput) => Promise<void>;
  onUpdateCollection: (id: string, name: string, description?: string) => Promise<void>;
  onDeleteCollection: (id: string) => Promise<void>;
  onDuplicateRequest: (collectionId: string, requestId: string) => Promise<void>;
  onDeleteRequest: (collectionId: string, requestId: string) => Promise<void>;
  activeEnvironmentName?: string;
}

export const CollectionsView: React.FC<CollectionsViewProps> = ({
  collections,
  onLoadRequest,
  onCreateCollection,
  onUpdateCollection,
  onDeleteCollection,
  onDuplicateRequest,
  onDeleteRequest,
  activeEnvironmentName = "Local",
}) => {
  const [searchQuery, setSearchQuery] = useState("");
  const [collapsedCollections, setCollapsedCollections] = useState<Record<string, boolean>>({});
  const [isCreatingCollection, setIsCreatingCollection] = useState(false);
  const [newColName, setNewColName] = useState("");
  const [newColDesc, setNewColDesc] = useState("");
  const [editingColId, setEditingColId] = useState<string | null>(null);
  const [editColName, setEditColName] = useState("");
  const [editColDesc, setEditColDesc] = useState("");
  const [busyActionId, setBusyActionId] = useState<string | null>(null);
  const [actionMessage, setActionMessage] = useState<string | null>(null);

  const toggleCollapse = (id: string) => {
    setCollapsedCollections((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const filteredCollections = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return collections;

    return collections
      .map((col) => {
        const matchColName = col.name.toLowerCase().includes(q);
        const matchColDesc = col.description?.toLowerCase().includes(q);
        const matchingRequests = col.requests.filter(
          (r) =>
            r.name.toLowerCase().includes(q) ||
            r.url.toLowerCase().includes(q) ||
            r.method.toLowerCase().includes(q) ||
            r.description?.toLowerCase().includes(q)
        );

        if (matchColName || matchColDesc) {
          return col;
        }

        if (matchingRequests.length > 0) {
          return { ...col, requests: matchingRequests };
        }

        return null;
      })
      .filter((c): c is Collection => c !== null);
  }, [collections, searchQuery]);

  const totalRequestsCount = useMemo(() => {
    return collections.reduce((acc, c) => acc + c.requests.length, 0);
  }, [collections]);

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newColName.trim()) return;
    setBusyActionId("new-collection");
    try {
      await onCreateCollection({
        name: newColName.trim(),
        description: newColDesc.trim() || undefined,
      });
      setNewColName("");
      setNewColDesc("");
      setIsCreatingCollection(false);
      setActionMessage("Collection created successfully");
      setTimeout(() => setActionMessage(null), 3000);
    } finally {
      setBusyActionId(null);
    }
  };

  const handleStartEdit = (col: Collection) => {
    setEditingColId(col.id);
    setEditColName(col.name);
    setEditColDesc(col.description || "");
  };

  const handleSaveEdit = async (id: string) => {
    if (!editColName.trim()) return;
    setBusyActionId(id);
    try {
      await onUpdateCollection(id, editColName.trim(), editColDesc.trim() || undefined);
      setEditingColId(null);
      setActionMessage("Collection updated successfully");
      setTimeout(() => setActionMessage(null), 3000);
    } finally {
      setBusyActionId(null);
    }
  };

  const handleDeleteCollectionClick = async (col: Collection) => {
    if (window.confirm(`Are you sure you want to delete collection "${col.name}" and all its saved requests?`)) {
      setBusyActionId(`del-${col.id}`);
      try {
        await onDeleteCollection(col.id);
        setActionMessage(`Deleted collection "${col.name}"`);
        setTimeout(() => setActionMessage(null), 3000);
      } finally {
        setBusyActionId(null);
      }
    }
  };

  const handleDeleteRequestClick = async (collectionId: string, req: SavedRequest) => {
    if (window.confirm(`Delete request "${req.name}"?`)) {
      setBusyActionId(`del-req-${req.id}`);
      try {
        await onDeleteRequest(collectionId, req.id);
        setActionMessage(`Deleted request "${req.name}"`);
        setTimeout(() => setActionMessage(null), 3000);
      } finally {
        setBusyActionId(null);
      }
    }
  };

  const handleDuplicateRequestClick = async (collectionId: string, req: SavedRequest) => {
    setBusyActionId(`dup-req-${req.id}`);
    try {
      await onDuplicateRequest(collectionId, req.id);
      setActionMessage(`Duplicated request "${req.name}"`);
      setTimeout(() => setActionMessage(null), 3000);
    } finally {
      setBusyActionId(null);
    }
  };

  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        height: "100%",
        width: "100%",
        overflow: "hidden",
        backgroundColor: "var(--bg-canvas)",
      }}
    >
      {/* Top Header & Actions */}
      <div
        style={{
          padding: "18px 24px 14px 24px",
          borderBottom: "1px solid var(--border-subtle)",
          backgroundColor: "var(--bg-surface)",
          display: "flex",
          flexDirection: "column",
          gap: 14,
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            flexWrap: "wrap",
            gap: 12,
          }}
        >
          {/* Header Title with Icon */}
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <div
              style={{
                width: 34,
                height: 34,
                borderRadius: 8,
                backgroundColor: "rgba(16, 185, 129, 0.12)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                border: "1px solid rgba(16, 185, 129, 0.25)",
                flexShrink: 0,
              }}
            >
              <FolderGit2 size={18} color="var(--accent-teal)" />
            </div>
            <div>
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <h2 style={{ fontSize: 16, fontWeight: 700, color: "var(--text-primary)", margin: 0 }}>
                  API Collections
                </h2>
                <span
                  style={{
                    fontSize: 11,
                    fontFamily: "var(--font-mono)",
                    backgroundColor: "var(--bg-input)",
                    color: "var(--accent-teal)",
                    padding: "2px 7px",
                    borderRadius: 10,
                    border: "1px solid var(--border-subtle)",
                  }}
                >
                  {collections.length} {collections.length === 1 ? "collection" : "collections"} • {totalRequestsCount} requests
                </span>
              </div>
              <p style={{ fontSize: 11, color: "var(--text-muted)", margin: "2px 0 0 0" }}>
                Organize reusable API requests evaluated against active environment:{" "}
                <strong style={{ color: "var(--accent-teal)" }}>{activeEnvironmentName}</strong>
              </p>
            </div>
          </div>

          {/* Action Buttons */}
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <button
              onClick={() => setIsCreatingCollection(true)}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 6,
                padding: "7px 14px",
                borderRadius: 6,
                backgroundColor: "var(--accent-teal)",
                border: "none",
                color: "#ffffff",
                fontSize: 12,
                fontWeight: 600,
                cursor: "pointer",
                boxShadow: "0 2px 8px var(--accent-teal-glow)",
              }}
            >
              <Plus size={14} />
              <span>New Collection</span>
            </button>
          </div>
        </div>

        {/* Search Input Bar */}
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <div
            style={{
              flex: "1 1 300px",
              display: "flex",
              alignItems: "center",
              backgroundColor: "var(--bg-input)",
              border: "1px solid var(--border-subtle)",
              borderRadius: 6,
              padding: "6px 12px",
              gap: 8,
            }}
          >
            <Search size={14} color="var(--text-muted)" style={{ flexShrink: 0 }} />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search collections & saved requests..."
              style={{
                background: "transparent",
                border: "none",
                color: "var(--text-primary)",
                fontSize: 12,
                width: "100%",
                outline: "none",
              }}
            />
            {searchQuery && (
              <button
                onClick={() => setSearchQuery("")}
                style={{
                  background: "transparent",
                  border: "none",
                  color: "var(--text-muted)",
                  padding: 2,
                  display: "flex",
                  alignItems: "center",
                  cursor: "pointer",
                }}
                title="Clear search"
              >
                <X size={13} />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Action Flash Alert Message */}
      {actionMessage && (
        <div
          style={{
            padding: "8px 24px",
            backgroundColor: "rgba(16, 185, 129, 0.12)",
            borderBottom: "1px solid rgba(16, 185, 129, 0.25)",
            fontSize: 12,
            color: "var(--accent-teal)",
            display: "flex",
            alignItems: "center",
            gap: 8,
          }}
        >
          <Check size={14} />
          <span>{actionMessage}</span>
        </div>
      )}

      {/* New Collection Inline Form Panel */}
      {isCreatingCollection && (
        <div
          style={{
            margin: "16px 24px 0 24px",
            padding: "16px 20px",
            backgroundColor: "var(--bg-surface)",
            border: "1px solid rgba(16, 185, 129, 0.3)",
            borderRadius: 8,
            boxShadow: "0 4px 12px rgba(0, 0, 0, 0.3)",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 12 }}>
            <Sparkles size={14} color="var(--accent-teal)" />
            <span style={{ fontSize: 12, fontWeight: 700, color: "var(--accent-teal)", textTransform: "uppercase", letterSpacing: "0.03em" }}>
              Create New Collection
            </span>
          </div>

          <form onSubmit={handleCreateSubmit} style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
              <div>
                <label style={{ display: "block", fontSize: 11, fontWeight: 600, color: "var(--text-secondary)", marginBottom: 4 }}>
                  Collection Name <span style={{ color: "var(--status-error)" }}>*</span>
                </label>
                <input
                  type="text"
                  value={newColName}
                  onChange={(e) => setNewColName(e.target.value)}
                  placeholder="e.g. Auth & User Management API"
                  autoFocus
                  required
                  style={{
                    width: "100%",
                    padding: "7px 10px",
                    backgroundColor: "var(--bg-input)",
                    border: "1px solid var(--border-subtle)",
                    borderRadius: 6,
                    color: "var(--text-primary)",
                    fontSize: 12,
                    outline: "none",
                  }}
                />
              </div>

              <div>
                <label style={{ display: "block", fontSize: 11, fontWeight: 600, color: "var(--text-secondary)", marginBottom: 4 }}>
                  Description (optional)
                </label>
                <input
                  type="text"
                  value={newColDesc}
                  onChange={(e) => setNewColDesc(e.target.value)}
                  placeholder="e.g. Authentication, token refresh, and profile endpoints"
                  style={{
                    width: "100%",
                    padding: "7px 10px",
                    backgroundColor: "var(--bg-input)",
                    border: "1px solid var(--border-subtle)",
                    borderRadius: 6,
                    color: "var(--text-primary)",
                    fontSize: 12,
                    outline: "none",
                  }}
                />
              </div>
            </div>

            <div style={{ display: "flex", alignItems: "center", justifyContent: "flex-end", gap: 8 }}>
              <button
                type="button"
                onClick={() => {
                  setIsCreatingCollection(false);
                  setNewColName("");
                  setNewColDesc("");
                }}
                style={{
                  padding: "6px 12px",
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
                disabled={busyActionId === "new-collection"}
                style={{
                  padding: "6px 16px",
                  fontSize: 12,
                  fontWeight: 600,
                  color: "#ffffff",
                  backgroundColor: "var(--accent-teal)",
                  border: "none",
                  borderRadius: 6,
                  cursor: "pointer",
                  boxShadow: "0 2px 8px var(--accent-teal-glow)",
                  opacity: busyActionId === "new-collection" ? 0.6 : 1,
                }}
              >
                {busyActionId === "new-collection" ? "Creating..." : "Save Collection"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Main Content Area */}
      <div style={{ flex: 1, overflowY: "auto", padding: "18px 24px", display: "flex", flexDirection: "column", gap: 16 }}>
        {filteredCollections.length === 0 ? (
          <div
            style={{
              padding: "48px 24px",
              textAlign: "center",
              border: "1px dashed var(--border-subtle)",
              borderRadius: 10,
              backgroundColor: "var(--bg-surface)",
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              gap: 10,
            }}
          >
            <div
              style={{
                width: 44,
                height: 44,
                borderRadius: 10,
                backgroundColor: "var(--bg-input)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                color: "var(--text-muted)",
              }}
            >
              <FolderGit2 size={24} />
            </div>
            <h3 style={{ fontSize: 14, fontWeight: 600, color: "var(--text-primary)", margin: 0 }}>
              {searchQuery ? "No matching collections or requests" : "No collections created yet"}
            </h3>
            <p style={{ fontSize: 12, color: "var(--text-muted)", maxWidth: 420, margin: 0 }}>
              {searchQuery
                ? `No requests matched query "${searchQuery}". Clear your search query to see all collections.`
                : "Create collections to organize your test requests, or save requests directly from the Request Builder in the Workbench."}
            </p>
            {!searchQuery && (
              <button
                onClick={() => setIsCreatingCollection(true)}
                style={{
                  marginTop: 6,
                  padding: "7px 16px",
                  fontSize: 12,
                  fontWeight: 600,
                  color: "var(--accent-teal)",
                  backgroundColor: "var(--accent-teal-soft)",
                  border: "1px solid rgba(16, 185, 129, 0.3)",
                  borderRadius: 6,
                  cursor: "pointer",
                }}
              >
                + Create Your First Collection
              </button>
            )}
          </div>
        ) : (
          filteredCollections.map((col) => {
            const isCollapsed = Boolean(collapsedCollections[col.id]);
            const isEditing = editingColId === col.id;

            return (
              <div
                key={col.id}
                style={{
                  backgroundColor: "var(--bg-surface)",
                  border: "1px solid var(--border-subtle)",
                  borderRadius: 10,
                  overflow: "hidden",
                  boxShadow: "0 2px 6px rgba(0, 0, 0, 0.2)",
                  transition: "border-color 0.15s ease",
                }}
              >
                {/* Collection Folder Header */}
                <div
                  style={{
                    padding: "12px 18px",
                    backgroundColor: "var(--bg-panel)",
                    borderBottom: isCollapsed ? "none" : "1px solid var(--border-subtle)",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 12,
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: 10, flex: 1, minWidth: 0 }}>
                    <button
                      onClick={() => toggleCollapse(col.id)}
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
                      title={isCollapsed ? "Expand Collection" : "Collapse Collection"}
                    >
                      {isCollapsed ? <ChevronRight size={16} /> : <ChevronDown size={16} />}
                    </button>

                    <div
                      style={{
                        color: "var(--accent-teal)",
                        display: "flex",
                        alignItems: "center",
                        flexShrink: 0,
                      }}
                    >
                      {isCollapsed ? <Folder size={17} /> : <FolderOpen size={17} />}
                    </div>

                    {isEditing ? (
                      <div style={{ display: "flex", alignItems: "center", gap: 8, flex: 1 }}>
                        <input
                          type="text"
                          value={editColName}
                          onChange={(e) => setEditColName(e.target.value)}
                          style={{
                            padding: "4px 8px",
                            backgroundColor: "var(--bg-input)",
                            border: "1px solid var(--border-medium)",
                            borderRadius: 4,
                            color: "var(--text-primary)",
                            fontSize: 12,
                            fontWeight: 600,
                            outline: "none",
                          }}
                        />
                        <input
                          type="text"
                          value={editColDesc}
                          onChange={(e) => setEditColDesc(e.target.value)}
                          placeholder="Description..."
                          style={{
                            padding: "4px 8px",
                            backgroundColor: "var(--bg-input)",
                            border: "1px solid var(--border-medium)",
                            borderRadius: 4,
                            color: "var(--text-secondary)",
                            fontSize: 12,
                            flex: 1,
                            outline: "none",
                          }}
                        />
                        <button
                          onClick={() => handleSaveEdit(col.id)}
                          style={{
                            padding: "4px 10px",
                            backgroundColor: "var(--accent-teal)",
                            color: "#ffffff",
                            fontSize: 11,
                            fontWeight: 600,
                            borderRadius: 4,
                            border: "none",
                            cursor: "pointer",
                          }}
                        >
                          Save
                        </button>
                        <button
                          onClick={() => setEditingColId(null)}
                          style={{
                            padding: "4px 8px",
                            color: "var(--text-muted)",
                            fontSize: 11,
                            background: "transparent",
                            border: "none",
                            cursor: "pointer",
                          }}
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <div style={{ minWidth: 0 }}>
                        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                          <span style={{ fontSize: 13, fontWeight: 700, color: "var(--text-primary)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                            {col.name}
                          </span>
                          <span
                            style={{
                              fontSize: 10,
                              fontFamily: "var(--font-mono)",
                              backgroundColor: "var(--bg-input)",
                              color: "var(--text-secondary)",
                              padding: "1px 6px",
                              borderRadius: 8,
                            }}
                          >
                            {col.requests.length} {col.requests.length === 1 ? "request" : "requests"}
                          </span>
                        </div>
                        {col.description && (
                          <p style={{ fontSize: 11, color: "var(--text-muted)", margin: "2px 0 0 0", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                            {col.description}
                          </p>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Actions on folder */}
                  {!isEditing && (
                    <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
                      <button
                        onClick={() => handleStartEdit(col)}
                        title="Rename Collection"
                        style={{
                          padding: "5px 7px",
                          color: "var(--text-muted)",
                          background: "transparent",
                          border: "none",
                          borderRadius: 4,
                          display: "flex",
                          alignItems: "center",
                          cursor: "pointer",
                        }}
                      >
                        <Edit2 size={13} />
                      </button>
                      <button
                        onClick={() => handleDeleteCollectionClick(col)}
                        title="Delete Collection"
                        style={{
                          padding: "5px 7px",
                          color: "var(--text-muted)",
                          background: "transparent",
                          border: "none",
                          borderRadius: 4,
                          display: "flex",
                          alignItems: "center",
                          cursor: "pointer",
                        }}
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  )}
                </div>

                {/* Saved Requests List */}
                {!isCollapsed && (
                  <div style={{ display: "flex", flexDirection: "column" }}>
                    {col.requests.length === 0 ? (
                      <div style={{ padding: "20px", textAlign: "center", fontSize: 12, color: "var(--text-dim)" }}>
                        This collection is empty. Open the Workbench, configure a request, and click "Save" to store it here.
                      </div>
                    ) : (
                      col.requests.map((req, idx) => {
                        const methodClass = `badge badge-method-${req.method.toLowerCase()}`;

                        return (
                          <div
                            key={req.id}
                            style={{
                              padding: "10px 18px",
                              display: "flex",
                              alignItems: "center",
                              justifyContent: "space-between",
                              gap: 14,
                              borderBottom: idx < col.requests.length - 1 ? "1px solid var(--border-subtle)" : "none",
                              backgroundColor: "var(--bg-surface)",
                              transition: "background-color 0.1s ease",
                            }}
                          >
                            {/* Request Info */}
                            <div style={{ display: "flex", alignItems: "center", gap: 12, minWidth: 0, flex: 1 }}>
                              <span className={methodClass} style={{ flexShrink: 0, minWidth: 52, textAlign: "center", justifyContent: "center" }}>
                                {req.method}
                              </span>

                              <div style={{ minWidth: 0 }}>
                                <div style={{ fontSize: 13, fontWeight: 600, color: "var(--text-primary)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                                  {req.name}
                                </div>
                                <div
                                  style={{
                                    fontSize: 11,
                                    fontFamily: "var(--font-mono)",
                                    color: "var(--text-secondary)",
                                    display: "flex",
                                    alignItems: "center",
                                    gap: 6,
                                    marginTop: 2,
                                    overflow: "hidden",
                                    textOverflow: "ellipsis",
                                    whiteSpace: "nowrap",
                                  }}
                                >
                                  <span>{req.url}</span>
                                  {req.params && req.params.length > 0 && (
                                    <span style={{ fontSize: 9, background: "var(--bg-input)", padding: "1px 4px", borderRadius: 4, color: "var(--text-muted)" }}>
                                      {req.params.length} params
                                    </span>
                                  )}
                                  {req.headers && req.headers.length > 0 && (
                                    <span style={{ fontSize: 9, background: "var(--bg-input)", padding: "1px 4px", borderRadius: 4, color: "var(--text-muted)" }}>
                                      {req.headers.length} headers
                                    </span>
                                  )}
                                </div>
                                {req.description && (
                                  <div style={{ fontSize: 11, color: "var(--text-muted)", marginTop: 2, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                                    {req.description}
                                  </div>
                                )}
                              </div>
                            </div>

                            {/* Actions on Request */}
                            <div style={{ display: "flex", alignItems: "center", gap: 6, flexShrink: 0 }}>
                              <button
                                onClick={() => onLoadRequest(req)}
                                style={{
                                  display: "flex",
                                  alignItems: "center",
                                  gap: 5,
                                  padding: "5px 10px",
                                  borderRadius: 5,
                                  backgroundColor: "var(--accent-teal-soft)",
                                  border: "1px solid rgba(16, 185, 129, 0.25)",
                                  color: "var(--accent-teal)",
                                  fontSize: 11,
                                  fontWeight: 600,
                                  cursor: "pointer",
                                }}
                                title="Load request into Workbench"
                              >
                                <Play size={11} fill="var(--accent-teal)" />
                                <span>Load</span>
                              </button>

                              <button
                                onClick={() => handleDuplicateRequestClick(col.id, req)}
                                style={{
                                  padding: "5px 7px",
                                  color: "var(--text-muted)",
                                  background: "transparent",
                                  border: "none",
                                  borderRadius: 4,
                                  display: "flex",
                                  alignItems: "center",
                                  cursor: "pointer",
                                }}
                                title="Duplicate request"
                              >
                                <Copy size={13} />
                              </button>

                              <button
                                onClick={() => handleDeleteRequestClick(col.id, req)}
                                style={{
                                  padding: "5px 7px",
                                  color: "var(--text-muted)",
                                  background: "transparent",
                                  border: "none",
                                  borderRadius: 4,
                                  display: "flex",
                                  alignItems: "center",
                                  cursor: "pointer",
                                }}
                                title="Delete request"
                              >
                                <Trash2 size={13} />
                              </button>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
