import React, { useState, useMemo } from "react";
import {
  Split,
  Plus,
  Search,
  Filter,
  Play,
  Copy,
  Check,
  Edit2,
  Trash2,
  Clock,
  Layers,
  Inbox,
  Sparkles,
  ToggleLeft,
  ToggleRight,
  ExternalLink,
} from "lucide-react";
import type {
  CustomRoute,
  HttpMethod,
  CreateCustomRouteInput,
  UpdateCustomRouteInput,
} from "../../types/playground.js";
import { RouteEditorModal } from "./RouteEditorModal.js";

interface RouteBuilderViewProps {
  routes: CustomRoute[];
  onCreateRoute: (input: CreateCustomRouteInput) => Promise<void>;
  onUpdateRoute: (id: string, input: UpdateCustomRouteInput) => Promise<void>;
  onDeleteRoute: (id: string) => Promise<void>;
  onToggleRoute: (id: string, enabled: boolean) => Promise<void>;
  onTestRouteInWorkbench: (route: CustomRoute) => void;
  baseUrl: string;
  isLoading: boolean;
}

export const RouteBuilderView: React.FC<RouteBuilderViewProps> = ({
  routes,
  onCreateRoute,
  onUpdateRoute,
  onDeleteRoute,
  onToggleRoute,
  onTestRouteInWorkbench,
  baseUrl,
  isLoading,
}) => {
  const [searchQuery, setSearchQuery] = useState("");
  const [methodFilter, setMethodFilter] = useState<string>("ALL");
  const [statusFilter, setStatusFilter] = useState<string>("ALL");

  const [isEditorOpen, setIsEditorOpen] = useState(false);
  const [editingRoute, setEditingRoute] = useState<CustomRoute | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const filteredRoutes = useMemo(() => {
    return routes.filter((r) => {
      if (methodFilter !== "ALL" && r.method !== methodFilter) {
        return false;
      }
      if (statusFilter === "ENABLED" && !r.enabled) {
        return false;
      }
      if (statusFilter === "DISABLED" && r.enabled) {
        return false;
      }
      if (searchQuery.trim()) {
        const query = searchQuery.toLowerCase().trim();
        const matchesName = r.name.toLowerCase().includes(query);
        const matchesPath = r.path.toLowerCase().includes(query);
        const matchesMethod = r.method.toLowerCase().includes(query);
        const matchesStatus = String(r.statusCode).includes(query);
        if (!matchesName && !matchesPath && !matchesMethod && !matchesStatus) {
          return false;
        }
      }
      return true;
    });
  }, [routes, methodFilter, statusFilter, searchQuery]);

  const enabledCount = routes.filter((r) => r.enabled).length;

  const handleOpenCreate = () => {
    setEditingRoute(null);
    setIsEditorOpen(true);
  };

  const handleOpenEdit = (route: CustomRoute) => {
    setEditingRoute(route);
    setIsEditorOpen(true);
  };

  const handleSaveRoute = async (data: CreateCustomRouteInput | UpdateCustomRouteInput) => {
    setIsSaving(true);
    try {
      if (editingRoute) {
        await onUpdateRoute(editingRoute.id, data);
      } else {
        await onCreateRoute(data as CreateCustomRouteInput);
      }
      setIsEditorOpen(false);
    } finally {
      setIsSaving(false);
    }
  };

  const handleCopyPath = (route: CustomRoute) => {
    const normalized = baseUrl.replace(/\/$/, "");
    const fullUrl = `${normalized}/api${route.path}`;
    navigator.clipboard.writeText(fullUrl);
    setCopiedId(route.id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        height: "100%",
        width: "100%",
        overflow: "hidden",
        background: "var(--bg-main)",
      }}
    >
      {/* Top Header & Actions */}
      <div
        style={{
          padding: "18px 26px 14px 26px",
          borderBottom: "1px solid var(--border-subtle)",
          background: "var(--bg-card)",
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
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <div
              style={{
                width: 32,
                height: 32,
                borderRadius: 8,
                background: "rgba(16, 185, 129, 0.15)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                border: "1px solid rgba(16, 185, 129, 0.3)",
              }}
            >
              <Split size={18} color="var(--accent-teal)" />
            </div>
            <div>
              <h2 style={{ fontSize: 16, fontWeight: 700, color: "var(--text-primary)", margin: 0 }}>
                Dynamic Route Builder &amp; Mock API Studio
              </h2>
              <p style={{ fontSize: 11, color: "var(--text-muted)", margin: 0 }}>
                Build, simulate, and persist custom API mock endpoints with parameterized paths and headers.
              </p>
            </div>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 8,
                padding: "6px 12px",
                borderRadius: 6,
                background: "var(--bg-surface)",
                border: "1px solid var(--border-subtle)",
                fontSize: 11,
              }}
            >
              <span style={{ color: "var(--text-muted)" }}>Active:</span>
              <span style={{ fontWeight: 600, color: "var(--accent-teal)" }}>{enabledCount}</span>
              <span style={{ color: "var(--text-muted)" }}>/ {routes.length} routes</span>
            </div>

            <button
              onClick={handleOpenCreate}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 6,
                padding: "7px 14px",
                borderRadius: 6,
                background: "var(--accent-teal)",
                border: "none",
                color: "#ffffff",
                fontSize: 12,
                fontWeight: 600,
                cursor: "pointer",
                boxShadow: "0 2px 8px rgba(16, 185, 129, 0.25)",
              }}
            >
              <Plus size={14} />
              <span>New Mock Route</span>
            </button>
          </div>
        </div>

        {/* Search & Filter Bar */}
        <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
          <div
            style={{
              flex: "1 1 220px",
              display: "flex",
              alignItems: "center",
              gap: 8,
              background: "var(--bg-surface)",
              borderRadius: 6,
              border: "1px solid var(--border-subtle)",
              padding: "5px 10px",
            }}
          >
            <Search size={13} color="var(--text-muted)" />
            <input
              type="text"
              placeholder="Search route name, method, or path..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              style={{
                background: "transparent",
                border: "none",
                outline: "none",
                color: "var(--text-primary)",
                fontSize: 11,
                width: "100%",
              }}
            />
          </div>

          {/* Method Filter */}
          <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
            {["ALL", "GET", "POST", "PUT", "PATCH", "DELETE"].map((m) => (
              <button
                key={m}
                onClick={() => setMethodFilter(m)}
                style={{
                  padding: "4px 8px",
                  borderRadius: 4,
                  fontSize: 10,
                  fontWeight: 600,
                  background: methodFilter === m ? "var(--bg-active)" : "var(--bg-surface)",
                  color: methodFilter === m ? "var(--accent-teal)" : "var(--text-muted)",
                  border: "1px solid var(--border-subtle)",
                  cursor: "pointer",
                }}
              >
                {m}
              </button>
            ))}
          </div>

          {/* Status Filter */}
          <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
            {[
              { id: "ALL", label: "All" },
              { id: "ENABLED", label: "Enabled" },
              { id: "DISABLED", label: "Disabled" },
            ].map((s) => (
              <button
                key={s.id}
                onClick={() => setStatusFilter(s.id)}
                style={{
                  padding: "4px 8px",
                  borderRadius: 4,
                  fontSize: 10,
                  fontWeight: 500,
                  background: statusFilter === s.id ? "var(--bg-active)" : "var(--bg-surface)",
                  color: statusFilter === s.id ? "var(--text-primary)" : "var(--text-muted)",
                  border: "1px solid var(--border-subtle)",
                  cursor: "pointer",
                }}
              >
                {s.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Routes List Area */}
      <div style={{ flex: 1, overflowY: "auto", padding: "18px 24px" }}>
        {filteredRoutes.length === 0 ? (
          <div
            style={{
              height: "100%",
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
              gap: 12,
              padding: 40,
              color: "var(--text-muted)",
            }}
          >
            <Inbox size={40} color="var(--border-subtle)" />
            <div style={{ textAlign: "center" }}>
              <div style={{ fontSize: 14, fontWeight: 600, color: "var(--text-secondary)" }}>
                {routes.length === 0 ? "No Custom Mock Routes Yet" : "No Matching Routes Found"}
              </div>
              <p style={{ fontSize: 11, maxWidth: 360, marginTop: 4, lineHeight: 1.45 }}>
                {routes.length === 0
                  ? "Create custom REST mock endpoints with dynamic JSON responses, parameterized paths, and simulated latency."
                  : "Try clearing your filters or search keywords to display your registered routes."}
              </p>
            </div>

            {routes.length === 0 && (
              <button
                onClick={handleOpenCreate}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 6,
                  padding: "8px 16px",
                  borderRadius: 6,
                  background: "var(--accent-teal)",
                  border: "none",
                  color: "#ffffff",
                  fontSize: 12,
                  fontWeight: 600,
                  cursor: "pointer",
                  marginTop: 6,
                }}
              >
                <Plus size={14} />
                <span>Create Your First Route</span>
              </button>
            )}
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            {filteredRoutes.map((route) => {
              const displayPath = `/api${route.path}`;
              const isCopied = copiedId === route.id;

              return (
                <div
                  key={route.id}
                  style={{
                    background: "var(--bg-card)",
                    border: "1px solid var(--border-subtle)",
                    borderRadius: 8,
                    padding: "14px 18px",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 16,
                    opacity: route.enabled ? 1 : 0.65,
                    transition: "all 0.15s ease",
                  }}
                >
                  {/* Left: Method, Path, Name, Meta */}
                  <div style={{ display: "flex", alignItems: "center", gap: 14, minWidth: 0 }}>
                    <span
                      className={`method-badge method-${route.method.toLowerCase()}`}
                      style={{ fontSize: 11, padding: "3px 8px" }}
                    >
                      {route.method}
                    </span>

                    <div style={{ display: "flex", flexDirection: "column", gap: 2, minWidth: 0 }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                        <span
                          style={{
                            fontSize: 13,
                            fontWeight: 600,
                            color: "var(--text-primary)",
                            fontFamily: "var(--font-mono)",
                          }}
                        >
                          {displayPath}
                        </span>
                        <span
                          style={{
                            fontSize: 10,
                            padding: "1px 6px",
                            borderRadius: 4,
                            background:
                              route.statusCode >= 200 && route.statusCode < 300
                                ? "rgba(16, 185, 129, 0.15)"
                                : "rgba(245, 158, 11, 0.15)",
                            color:
                              route.statusCode >= 200 && route.statusCode < 300
                                ? "#10b981"
                                : "#f59e0b",
                            fontWeight: 600,
                          }}
                        >
                          {route.statusCode}
                        </span>
                        {route.delayMs > 0 && (
                          <span
                            style={{
                              fontSize: 10,
                              color: "var(--text-muted)",
                              display: "flex",
                              alignItems: "center",
                              gap: 3,
                            }}
                          >
                            <Clock size={10} />
                            <span>{route.delayMs}ms</span>
                          </span>
                        )}
                      </div>

                      <div style={{ fontSize: 11, color: "var(--text-muted)" }}>
                        {route.name}
                      </div>
                    </div>
                  </div>

                  {/* Right Actions: Test, Copy, Edit, Toggle, Delete */}
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    {/* Test in Workbench button */}
                    <button
                      onClick={() => onTestRouteInWorkbench(route)}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 5,
                        padding: "5px 10px",
                        borderRadius: 5,
                        background: "var(--bg-surface)",
                        border: "1px solid var(--border-subtle)",
                        color: "var(--accent-teal)",
                        fontSize: 11,
                        fontWeight: 600,
                        cursor: "pointer",
                      }}
                      title="Load and test this endpoint in Request Workbench"
                    >
                      <Play size={11} fill="currentColor" />
                      <span>Test</span>
                    </button>

                    {/* Copy Path */}
                    <button
                      onClick={() => handleCopyPath(route)}
                      style={{
                        padding: "5px 8px",
                        borderRadius: 5,
                        background: "var(--bg-surface)",
                        border: "1px solid var(--border-subtle)",
                        color: "var(--text-secondary)",
                        fontSize: 11,
                        cursor: "pointer",
                        display: "flex",
                        alignItems: "center",
                        gap: 4,
                      }}
                      title="Copy full endpoint URL to clipboard"
                    >
                      {isCopied ? <Check size={12} color="#10b981" /> : <Copy size={12} />}
                      <span>{isCopied ? "Copied" : "Copy"}</span>
                    </button>

                    {/* Edit */}
                    <button
                      onClick={() => handleOpenEdit(route)}
                      style={{
                        padding: "5px 8px",
                        borderRadius: 5,
                        background: "var(--bg-surface)",
                        border: "1px solid var(--border-subtle)",
                        color: "var(--text-secondary)",
                        cursor: "pointer",
                      }}
                      title="Edit route configuration"
                    >
                      <Edit2 size={12} />
                    </button>

                    {/* Enable/Disable Toggle */}
                    <button
                      onClick={() => onToggleRoute(route.id, !route.enabled)}
                      style={{
                        padding: "5px 8px",
                        borderRadius: 5,
                        background: "var(--bg-surface)",
                        border: "1px solid var(--border-subtle)",
                        color: route.enabled ? "var(--accent-teal)" : "var(--text-muted)",
                        cursor: "pointer",
                        display: "flex",
                        alignItems: "center",
                        gap: 4,
                      }}
                      title={route.enabled ? "Click to disable route" : "Click to enable route"}
                    >
                      {route.enabled ? <ToggleRight size={14} /> : <ToggleLeft size={14} />}
                      <span style={{ fontSize: 10 }}>{route.enabled ? "ON" : "OFF"}</span>
                    </button>

                    {/* Delete */}
                    <button
                      onClick={() => {
                        if (window.confirm(`Are you sure you want to delete mock route "${route.name}"?`)) {
                          onDeleteRoute(route.id);
                        }
                      }}
                      style={{
                        padding: "5px 8px",
                        borderRadius: 5,
                        background: "var(--bg-surface)",
                        border: "1px solid var(--border-subtle)",
                        color: "var(--text-muted)",
                        cursor: "pointer",
                      }}
                      title="Delete mock route"
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Editor Modal */}
      <RouteEditorModal
        isOpen={isEditorOpen}
        onClose={() => setIsEditorOpen(false)}
        onSave={handleSaveRoute}
        initialRoute={editingRoute}
        isSaving={isSaving}
      />
    </div>
  );
};
