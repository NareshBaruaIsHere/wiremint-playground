import React, { useState, useMemo } from "react";
import {
  History,
  RotateCw,
  Trash2,
  Search,
  Filter,
  Clock,
  Layers,
  ArrowUpRight,
  ShieldCheck,
  CheckCircle2,
  AlertCircle,
  Radio,
  Inbox,
  Play,
} from "lucide-react";
import type {
  InspectedRequestRecord,
  InspectorStats,
  RequestConfig,
} from "../../types/playground.js";
import { RequestDetailPanel } from "./RequestDetailPanel.js";

interface RequestInspectorViewProps {
  records: InspectedRequestRecord[];
  stats: InspectorStats | null;
  isLoading: boolean;
  onRefresh: () => Promise<void>;
  onClearHistory: () => Promise<void>;
  onLoadIntoBuilder?: (config: RequestConfig) => void;
  onNavigateToWorkbench?: () => void;
  autoRefresh: boolean;
  onToggleAutoRefresh: (enabled: boolean) => void;
}

export const RequestInspectorView: React.FC<RequestInspectorViewProps> = ({
  records,
  stats,
  isLoading,
  onRefresh,
  onClearHistory,
  onLoadIntoBuilder,
  onNavigateToWorkbench,
  autoRefresh,
  onToggleAutoRefresh,
}) => {
  const [selectedRecordId, setSelectedRecordId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [methodFilter, setMethodFilter] = useState<string>("ALL");
  const [statusFilter, setStatusFilter] = useState<string>("ALL");

  const filteredRecords = useMemo(() => {
    return records.filter((r) => {
      // Method filter
      if (methodFilter !== "ALL" && r.method.toUpperCase() !== methodFilter) {
        return false;
      }

      // Status/Outcome filter
      if (statusFilter === "SUCCESS" && (r.outcome !== "success" || (r.statusCode && r.statusCode >= 400))) {
        return false;
      }
      if (statusFilter === "ERROR" && r.outcome === "success" && (!r.statusCode || r.statusCode < 400)) {
        return false;
      }

      // Search query filter
      if (searchQuery.trim()) {
        const query = searchQuery.toLowerCase().trim();
        const matchesPath = r.path.toLowerCase().includes(query);
        const matchesUrl = r.url.toLowerCase().includes(query);
        const matchesScenario = (r.scenarioId || "").toLowerCase().includes(query);
        const matchesStatus = String(r.statusCode || "").includes(query);
        if (!matchesPath && !matchesUrl && !matchesScenario && !matchesStatus) {
          return false;
        }
      }

      return true;
    });
  }, [records, methodFilter, statusFilter, searchQuery]);

  const selectedRecord = useMemo(() => {
    if (!selectedRecordId) return null;
    return records.find((r) => r.id === selectedRecordId) || null;
  }, [records, selectedRecordId]);

  const getStatusStyle = (status?: number) => {
    if (!status) return { bg: "rgba(244, 63, 94, 0.15)", text: "#f43f5e", border: "rgba(244, 63, 94, 0.3)" };
    if (status >= 200 && status < 300) return { bg: "rgba(16, 185, 129, 0.15)", text: "#10b981", border: "rgba(16, 185, 129, 0.3)" };
    if (status >= 300 && status < 400) return { bg: "rgba(6, 182, 212, 0.15)", text: "#06b6d4", border: "rgba(6, 182, 212, 0.3)" };
    if (status >= 400 && status < 500) return { bg: "rgba(245, 158, 11, 0.15)", text: "#f59e0b", border: "rgba(245, 158, 11, 0.3)" };
    return { bg: "rgba(244, 63, 94, 0.15)", text: "#f43f5e", border: "rgba(244, 63, 94, 0.3)" };
  };

  return (
    <div
      style={{
        display: "flex",
        height: "100%",
        width: "100%",
        overflow: "hidden",
        background: "var(--bg-main)",
      }}
    >
      {/* Left / Main Table View */}
      <div
        style={{
          flex: selectedRecord ? "1 1 55%" : "1 1 100%",
          display: "flex",
          flexDirection: "column",
          height: "100%",
          overflow: "hidden",
          borderRight: selectedRecord ? "1px solid var(--border-subtle)" : "none",
          transition: "flex 0.15s ease",
        }}
      >
        {/* Header & Stats Bar */}
        <div
          style={{
            padding: "18px 24px 14px 24px",
            borderBottom: "1px solid var(--border-subtle)",
            display: "flex",
            flexDirection: "column",
            gap: 14,
            background: "var(--bg-card)",
          }}
        >
          {/* Top row */}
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
                <History size={18} color="var(--accent-teal)" />
              </div>
              <div>
                <h2 style={{ fontSize: 16, fontWeight: 700, color: "var(--text-primary)", margin: 0 }}>
                  Request Inspector &amp; History
                </h2>
                <p style={{ fontSize: 11, color: "var(--text-muted)", margin: 0 }}>
                  Live in-memory request records captured by Wiremint with automatic credential redaction.
                </p>
              </div>
            </div>

            {/* Actions */}
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              {/* Auto refresh pill */}
              <button
                onClick={() => onToggleAutoRefresh(!autoRefresh)}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 6,
                  padding: "5px 10px",
                  borderRadius: 6,
                  background: autoRefresh ? "rgba(16, 185, 129, 0.12)" : "var(--bg-input)",
                  border: `1px solid ${autoRefresh ? "rgba(16, 185, 129, 0.4)" : "var(--border-subtle)"}`,
                  color: autoRefresh ? "var(--accent-teal)" : "var(--text-secondary)",
                  fontSize: 11,
                  fontWeight: 500,
                  cursor: "pointer",
                }}
              >
                <Radio size={12} color={autoRefresh ? "#10b981" : "var(--text-muted)"} />
                <span>Auto-Refresh {autoRefresh ? "ON" : "OFF"}</span>
              </button>

              <button
                onClick={onRefresh}
                disabled={isLoading}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 5,
                  padding: "5px 10px",
                  borderRadius: 6,
                  background: "var(--bg-input)",
                  border: "1px solid var(--border-subtle)",
                  color: "var(--text-secondary)",
                  fontSize: 11,
                  fontWeight: 500,
                  cursor: "pointer",
                }}
                title="Refresh history"
              >
                <RotateCw size={12} className={isLoading ? "animate-spin" : ""} />
                <span>Refresh</span>
              </button>

              <button
                onClick={onClearHistory}
                disabled={records.length === 0 || isLoading}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 5,
                  padding: "5px 10px",
                  borderRadius: 6,
                  background: "var(--bg-input)",
                  border: "1px solid var(--border-subtle)",
                  color: records.length === 0 ? "var(--text-dim)" : "#f43f5e",
                  fontSize: 11,
                  fontWeight: 500,
                  cursor: records.length === 0 ? "not-allowed" : "pointer",
                }}
                title="Clear all recorded requests"
              >
                <Trash2 size={12} />
                <span>Clear History</span>
              </button>
            </div>
          </div>

          {/* Stats Bar */}
          {stats && (
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 16,
                flexWrap: "wrap",
                fontSize: 11,
                padding: "8px 12px",
                borderRadius: 6,
                background: "var(--bg-surface)",
                border: "1px solid var(--border-subtle)",
              }}
            >
              <div>
                <span style={{ color: "var(--text-muted)" }}>Total Retained: </span>
                <span style={{ fontWeight: 600, color: "var(--text-primary)" }}>
                  {stats.totalRequests}
                </span>
              </div>
              <div style={{ color: "var(--border-subtle)" }}>•</div>
              <div>
                <span style={{ color: "var(--text-muted)" }}>Successful: </span>
                <span style={{ fontWeight: 600, color: "#10b981" }}>
                  {stats.successfulRequests}
                </span>
              </div>
              <div style={{ color: "var(--border-subtle)" }}>•</div>
              <div>
                <span style={{ color: "var(--text-muted)" }}>Errors: </span>
                <span style={{ fontWeight: 600, color: stats.failedRequests > 0 ? "#f43f5e" : "var(--text-muted)" }}>
                  {stats.failedRequests}
                </span>
              </div>
              <div style={{ color: "var(--border-subtle)" }}>•</div>
              <div>
                <span style={{ color: "var(--text-muted)" }}>Avg Duration: </span>
                <span style={{ fontWeight: 600, color: "var(--text-primary)" }}>
                  {Math.round(stats.averageDuration)} ms
                </span>
              </div>
            </div>
          )}

          {/* Filters Row */}
          <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
            {/* Search */}
            <div
              style={{
                flex: "1 1 200px",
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
                placeholder="Search path, scenario, or status code..."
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

            {/* Method filter */}
            <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
              {["ALL", "GET", "POST"].map((method) => (
                <button
                  key={method}
                  onClick={() => setMethodFilter(method)}
                  style={{
                    padding: "4px 8px",
                    borderRadius: 4,
                    fontSize: 10,
                    fontWeight: 600,
                    background: methodFilter === method ? "var(--bg-active)" : "var(--bg-surface)",
                    color: methodFilter === method ? "var(--accent-teal)" : "var(--text-muted)",
                    border: "1px solid var(--border-subtle)",
                    cursor: "pointer",
                  }}
                >
                  {method}
                </button>
              ))}
            </div>

            {/* Status filter */}
            <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
              {[
                { id: "ALL", label: "All Status" },
                { id: "SUCCESS", label: "Success" },
                { id: "ERROR", label: "Errors" },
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

        {/* Requests List */}
        <div style={{ flex: 1, overflowY: "auto" }}>
          {filteredRecords.length === 0 ? (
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
              <Inbox size={36} color="var(--border-subtle)" />
              <div style={{ textAlign: "center" }}>
                <div style={{ fontSize: 13, fontWeight: 600, color: "var(--text-secondary)" }}>
                  {records.length === 0 ? "No Requests Recorded" : "No Matching Requests"}
                </div>
                <p style={{ fontSize: 11, maxWidth: 300, marginTop: 4, lineHeight: 1.4 }}>
                  {records.length === 0
                    ? "Send requests through the Workbench or execute API calls against the backend to inspect them here."
                    : "Try adjusting or clearing your filters to see other recorded requests."}
                </p>
              </div>

              {records.length === 0 && onNavigateToWorkbench && (
                <button
                  onClick={onNavigateToWorkbench}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 6,
                    padding: "7px 14px",
                    borderRadius: 6,
                    background: "var(--bg-input)",
                    border: "1px solid var(--border-subtle)",
                    color: "var(--accent-teal)",
                    fontSize: 11,
                    fontWeight: 600,
                    cursor: "pointer",
                    marginTop: 6,
                  }}
                >
                  <Play size={12} />
                  <span>Send Request in Workbench</span>
                </button>
              )}
            </div>
          ) : (
            <table
              style={{
                width: "100%",
                borderCollapse: "collapse",
                fontSize: 11,
                textAlign: "left",
              }}
            >
              <thead>
                <tr
                  style={{
                    background: "var(--bg-surface)",
                    borderBottom: "1px solid var(--border-subtle)",
                    color: "var(--text-muted)",
                    fontSize: 10,
                    textTransform: "uppercase",
                    letterSpacing: "0.05em",
                  }}
                >
                  <th style={{ padding: "8px 16px", width: 70 }}>Method</th>
                  <th style={{ padding: "8px 16px" }}>Path / Endpoint</th>
                  <th style={{ padding: "8px 16px", width: 80 }}>Status</th>
                  <th style={{ padding: "8px 16px", width: 90 }}>Duration</th>
                  <th style={{ padding: "8px 16px", width: 110 }}>Scenario</th>
                  <th style={{ padding: "8px 16px", width: 90, textAlign: "right" }}>Time</th>
                </tr>
              </thead>
              <tbody>
                {filteredRecords.map((req) => {
                  const isSelected = selectedRecordId === req.id;
                  const statusStyle = getStatusStyle(req.statusCode);

                  return (
                    <tr
                      key={req.id}
                      onClick={() => setSelectedRecordId(isSelected ? null : req.id)}
                      style={{
                        borderBottom: "1px solid var(--border-subtle)",
                        background: isSelected ? "var(--bg-active)" : "transparent",
                        cursor: "pointer",
                        transition: "background 0.1s ease",
                      }}
                      className="inspector-row"
                    >
                      {/* Method */}
                      <td style={{ padding: "10px 16px" }}>
                        <span
                          className={`method-badge method-${req.method.toLowerCase()}`}
                          style={{ fontSize: 10, padding: "2px 6px" }}
                        >
                          {req.method}
                        </span>
                      </td>

                      {/* Path */}
                      <td style={{ padding: "10px 16px" }}>
                        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                          <span
                            style={{
                              fontFamily: "var(--font-mono)",
                              fontWeight: 500,
                              color: isSelected ? "var(--accent-teal)" : "var(--text-primary)",
                            }}
                          >
                            {req.path}
                          </span>
                        </div>
                      </td>

                      {/* Status */}
                      <td style={{ padding: "10px 16px" }}>
                        <span
                          style={{
                            padding: "2px 6px",
                            borderRadius: 4,
                            fontSize: 10,
                            fontWeight: 600,
                            background: statusStyle.bg,
                            color: statusStyle.text,
                            border: `1px solid ${statusStyle.border}`,
                          }}
                        >
                          {req.statusCode ?? "ERR"}
                        </span>
                      </td>

                      {/* Duration */}
                      <td style={{ padding: "10px 16px", color: "var(--text-secondary)" }}>
                        {req.duration != null ? `${req.duration} ms` : "—"}
                      </td>

                      {/* Scenario */}
                      <td style={{ padding: "10px 16px" }}>
                        <span
                          style={{
                            fontSize: 10,
                            fontFamily: "var(--font-mono)",
                            padding: "2px 6px",
                            borderRadius: 4,
                            background: "var(--bg-surface)",
                            color: req.scenarioId && req.scenarioId !== "default" ? "var(--accent-teal)" : "var(--text-muted)",
                            border: "1px solid var(--border-subtle)",
                          }}
                        >
                          {req.scenarioId || "default"}
                        </span>
                      </td>

                      {/* Time */}
                      <td style={{ padding: "10px 16px", textAlign: "right", color: "var(--text-muted)" }}>
                        {new Date(req.timestamp).toLocaleTimeString()}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {/* Right Drawer: Inspection Details */}
      {selectedRecord && (
        <div style={{ flex: "1 1 45%", height: "100%", overflow: "hidden" }}>
          <RequestDetailPanel
            record={selectedRecord}
            onClose={() => setSelectedRecordId(null)}
            onLoadIntoBuilder={(config) => {
              if (onLoadIntoBuilder) {
                onLoadIntoBuilder(config);
              }
              if (onNavigateToWorkbench) {
                onNavigateToWorkbench();
              }
            }}
          />
        </div>
      )}
    </div>
  );
};
