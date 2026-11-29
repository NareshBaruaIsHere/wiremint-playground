import React, { useState } from "react";
import {
  X,
  Clock,
  Layers,
  ArrowUpRight,
  ShieldCheck,
  RotateCw,
  Copy,
  Check,
  AlertTriangle,
  FileJson,
  Activity,
} from "lucide-react";
import type { InspectedRequestRecord, RequestConfig } from "../../types/playground.js";
import { buildApiUrl } from "../../config.js";

interface RequestDetailPanelProps {
  record: InspectedRequestRecord;
  onClose: () => void;
  onLoadIntoBuilder?: (config: RequestConfig) => void;
}

export const RequestDetailPanel: React.FC<RequestDetailPanelProps> = ({
  record,
  onClose,
  onLoadIntoBuilder,
}) => {
  const [activeTab, setActiveTab] = useState<"request" | "response" | "simulation">("response");
  const [copied, setCopied] = useState(false);

  const getStatusBadgeColor = (status?: number) => {
    if (!status) return { bg: "rgba(244, 63, 94, 0.15)", text: "#f43f5e", border: "rgba(244, 63, 94, 0.3)" };
    if (status >= 200 && status < 300) return { bg: "rgba(16, 185, 129, 0.15)", text: "#10b981", border: "rgba(16, 185, 129, 0.3)" };
    if (status >= 300 && status < 400) return { bg: "rgba(6, 182, 212, 0.15)", text: "#06b6d4", border: "rgba(6, 182, 212, 0.3)" };
    if (status >= 400 && status < 500) return { bg: "rgba(245, 158, 11, 0.15)", text: "#f59e0b", border: "rgba(245, 158, 11, 0.3)" };
    return { bg: "rgba(244, 63, 94, 0.15)", text: "#f43f5e", border: "rgba(244, 63, 94, 0.3)" };
  };

  const statusColors = getStatusBadgeColor(record.statusCode);

  const handleCopyCurl = () => {
    let curl = `curl -X ${record.method} "${record.url}"`;
    const headers = record.request.headers;
    Object.entries(headers).forEach(([k, v]) => {
      if (v !== "[REDACTED]") {
        curl += ` \\\n  -H "${k}: ${v}"`;
      }
    });
    if (record.request.body) {
      curl += ` \\\n  -d '${JSON.stringify(record.request.body)}'`;
    }
    navigator.clipboard.writeText(curl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleReplay = () => {
    if (!onLoadIntoBuilder) return;

    const headersList = Object.entries(record.request.headers || {}).map(([key, value], idx) => ({
      id: `h_rep_${idx}`,
      key,
      value: String(value),
      enabled: value !== "[REDACTED]",
    }));

    const paramsList = Object.entries(record.query || {}).map(([key, value], idx) => ({
      id: `p_rep_${idx}`,
      key,
      value: Array.isArray(value) ? value.join(",") : String(value),
      enabled: true,
    }));

    const config: RequestConfig = {
      method: record.method as any,
      url: record.url.startsWith("http") ? record.url : buildApiUrl(record.url),
      headers: headersList,
      params: paramsList,
      body: record.request.body ? JSON.stringify(record.request.body, null, 2) : "",
      authType: "none",
    };

    onLoadIntoBuilder(config);
  };

  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        height: "100%",
        background: "var(--bg-card)",
        borderLeft: "1px solid var(--border-subtle)",
      }}
    >
      {/* Header */}
      <div
        style={{
          padding: "16px 20px",
          borderBottom: "1px solid var(--border-subtle)",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 12,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0 }}>
          <span
            className={`method-badge method-${record.method.toLowerCase()}`}
            style={{ fontSize: 11, padding: "2px 8px" }}
          >
            {record.method}
          </span>
          <span
            style={{
              fontSize: 13,
              fontWeight: 600,
              color: "var(--text-primary)",
              fontFamily: "var(--font-mono)",
              overflow: "hidden",
              textOverflow: "ellipsis",
              whiteSpace: "nowrap",
            }}
          >
            {record.path}
          </span>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <button
            onClick={handleCopyCurl}
            title="Copy as cURL command"
            style={{
              padding: "5px 10px",
              borderRadius: 5,
              background: "var(--bg-surface)",
              border: "1px solid var(--border-subtle)",
              color: "var(--text-secondary)",
              fontSize: 11,
              display: "flex",
              alignItems: "center",
              gap: 5,
              cursor: "pointer",
            }}
          >
            {copied ? <Check size={12} color="#10b981" /> : <Copy size={12} />}
            <span>{copied ? "Copied" : "cURL"}</span>
          </button>

          {onLoadIntoBuilder && (
            <button
              onClick={handleReplay}
              title="Load request into Workbench"
              style={{
                padding: "5px 10px",
                borderRadius: 5,
                background: "var(--bg-surface)",
                border: "1px solid var(--border-subtle)",
                color: "var(--accent-teal)",
                fontSize: 11,
                display: "flex",
                alignItems: "center",
                gap: 5,
                cursor: "pointer",
              }}
            >
              <RotateCw size={12} />
              <span>Replay</span>
            </button>
          )}

          <button
            onClick={onClose}
            style={{
              background: "transparent",
              border: "none",
              color: "var(--text-muted)",
              cursor: "pointer",
              padding: 4,
            }}
          >
            <X size={16} />
          </button>
        </div>
      </div>

      {/* Meta Bar */}
      <div
        style={{
          padding: "10px 20px",
          background: "var(--bg-surface)",
          borderBottom: "1px solid var(--border-subtle)",
          display: "flex",
          alignItems: "center",
          gap: 16,
          flexWrap: "wrap",
          fontSize: 11,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
          <span style={{ color: "var(--text-muted)" }}>Status:</span>
          <span
            style={{
              padding: "2px 7px",
              borderRadius: 4,
              fontSize: 11,
              fontWeight: 600,
              background: statusColors.bg,
              color: statusColors.text,
              border: `1px solid ${statusColors.border}`,
            }}
          >
            {record.statusCode ?? "ERR"}
          </span>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 5, color: "var(--text-secondary)" }}>
          <Clock size={12} color="var(--text-muted)" />
          <span>{record.duration != null ? `${record.duration} ms` : "—"}</span>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 5, color: "var(--text-secondary)" }}>
          <Layers size={12} color="var(--text-muted)" />
          <span>Scenario:</span>
          <span
            style={{
              fontWeight: 600,
              color: "var(--text-primary)",
              fontFamily: "var(--font-mono)",
            }}
          >
            {record.scenarioId || "default"}
          </span>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 5, color: "var(--text-secondary)" }}>
          <Activity size={12} color="var(--text-muted)" />
          <span>Outcome:</span>
          <span
            style={{
              textTransform: "capitalize",
              color: record.outcome === "success" ? "#10b981" : "#f43f5e",
              fontWeight: 500,
            }}
          >
            {record.outcome}
          </span>
        </div>

        <div style={{ marginLeft: "auto", color: "var(--text-muted)" }}>
          {new Date(record.timestamp).toLocaleTimeString()}
        </div>
      </div>

      {/* Tabs */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          padding: "0 20px",
          borderBottom: "1px solid var(--border-subtle)",
          background: "var(--bg-card)",
          gap: 16,
        }}
      >
        <button
          onClick={() => setActiveTab("response")}
          style={{
            padding: "10px 4px",
            background: "transparent",
            border: "none",
            borderBottom: activeTab === "response" ? "2px solid var(--accent-teal)" : "2px solid transparent",
            color: activeTab === "response" ? "var(--accent-teal)" : "var(--text-secondary)",
            fontSize: 12,
            fontWeight: 500,
            cursor: "pointer",
          }}
        >
          Response Data
        </button>

        <button
          onClick={() => setActiveTab("request")}
          style={{
            padding: "10px 4px",
            background: "transparent",
            border: "none",
            borderBottom: activeTab === "request" ? "2px solid var(--accent-teal)" : "2px solid transparent",
            color: activeTab === "request" ? "var(--accent-teal)" : "var(--text-secondary)",
            fontSize: 12,
            fontWeight: 500,
            cursor: "pointer",
          }}
        >
          Request Payload &amp; Headers
        </button>

        <button
          onClick={() => setActiveTab("simulation")}
          style={{
            padding: "10px 4px",
            background: "transparent",
            border: "none",
            borderBottom: activeTab === "simulation" ? "2px solid var(--accent-teal)" : "2px solid transparent",
            color: activeTab === "simulation" ? "var(--accent-teal)" : "var(--text-secondary)",
            fontSize: 12,
            fontWeight: 500,
            cursor: "pointer",
          }}
        >
          Simulation Context
        </button>
      </div>

      {/* Tab Body */}
      <div style={{ flex: 1, overflowY: "auto", padding: "16px 20px" }}>
        {activeTab === "response" && (
          <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            {/* Error banner if present */}
            {record.error && (
              <div
                style={{
                  background: "rgba(244, 63, 94, 0.1)",
                  border: "1px solid rgba(244, 63, 94, 0.3)",
                  borderRadius: 6,
                  padding: "10px 14px",
                  display: "flex",
                  alignItems: "flex-start",
                  gap: 10,
                }}
              >
                <AlertTriangle size={16} color="#f43f5e" style={{ marginTop: 2, flexShrink: 0 }} />
                <div>
                  <div style={{ fontSize: 12, fontWeight: 600, color: "#f43f5e" }}>
                    {record.error.name}: {record.error.message}
                  </div>
                  {record.error.code && (
                    <div style={{ fontSize: 11, color: "var(--text-muted)", marginTop: 2 }}>
                      Error Code: {record.error.code}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Response Body */}
            <div>
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  marginBottom: 8,
                }}
              >
                <span style={{ fontSize: 12, fontWeight: 600, color: "var(--text-primary)" }}>
                  Response Body
                </span>
                <span style={{ fontSize: 11, color: "var(--text-muted)" }}>application/json</span>
              </div>

              <div
                style={{
                  background: "var(--bg-surface)",
                  borderRadius: 6,
                  border: "1px solid var(--border-subtle)",
                  padding: "12px 14px",
                  maxHeight: 280,
                  overflowY: "auto",
                }}
              >
                {record.response?.body !== undefined ? (
                  <pre
                    style={{
                      margin: 0,
                      fontFamily: "var(--font-mono)",
                      fontSize: 11,
                      lineHeight: 1.5,
                      color: "var(--text-primary)",
                      whiteSpace: "pre-wrap",
                      wordBreak: "break-word",
                    }}
                  >
                    {typeof record.response.body === "object"
                      ? JSON.stringify(record.response.body, null, 2)
                      : String(record.response.body)}
                  </pre>
                ) : (
                  <span style={{ fontSize: 11, color: "var(--text-muted)", fontStyle: "italic" }}>
                    No response body captured.
                  </span>
                )}
              </div>
            </div>

            {/* Response Headers */}
            {record.response?.headers && Object.keys(record.response.headers).length > 0 && (
              <div>
                <div style={{ fontSize: 12, fontWeight: 600, color: "var(--text-primary)", marginBottom: 8 }}>
                  Response Headers
                </div>
                <div
                  style={{
                    background: "var(--bg-surface)",
                    borderRadius: 6,
                    border: "1px solid var(--border-subtle)",
                    overflow: "hidden",
                  }}
                >
                  <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 11 }}>
                    <tbody>
                      {Object.entries(record.response.headers).map(([key, value], idx) => (
                        <tr
                          key={key}
                          style={{
                            borderBottom: idx === Object.keys(record.response!.headers).length - 1 ? "none" : "1px solid var(--border-subtle)",
                          }}
                        >
                          <td
                            style={{
                              padding: "6px 12px",
                              color: "var(--text-secondary)",
                              fontFamily: "var(--font-mono)",
                              width: "35%",
                              borderRight: "1px solid var(--border-subtle)",
                            }}
                          >
                            {key}
                          </td>
                          <td
                            style={{
                              padding: "6px 12px",
                              color: "var(--text-primary)",
                              fontFamily: "var(--font-mono)",
                              wordBreak: "break-all",
                            }}
                          >
                            {String(value)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        )}

        {activeTab === "request" && (
          <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            {/* Headers with Redaction highlighting */}
            <div>
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  marginBottom: 8,
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                  <span style={{ fontSize: 12, fontWeight: 600, color: "var(--text-primary)" }}>
                    Request Headers
                  </span>
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 4,
                      fontSize: 10,
                      color: "#10b981",
                      background: "rgba(16, 185, 129, 0.1)",
                      padding: "1px 6px",
                      borderRadius: 4,
                    }}
                  >
                    <ShieldCheck size={11} />
                    <span>Sensitive Keys Redacted</span>
                  </div>
                </div>
              </div>

              <div
                style={{
                  background: "var(--bg-surface)",
                  borderRadius: 6,
                  border: "1px solid var(--border-subtle)",
                  overflow: "hidden",
                }}
              >
                <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 11 }}>
                  <tbody>
                    {Object.entries(record.request.headers || {}).map(([key, value], idx) => {
                      const isRedacted = value === "[REDACTED]";
                      return (
                        <tr
                          key={key}
                          style={{
                            borderBottom: idx === Object.keys(record.request.headers).length - 1 ? "none" : "1px solid var(--border-subtle)",
                            background: isRedacted ? "rgba(244, 63, 94, 0.04)" : "transparent",
                          }}
                        >
                          <td
                            style={{
                              padding: "6px 12px",
                              color: "var(--text-secondary)",
                              fontFamily: "var(--font-mono)",
                              width: "35%",
                              borderRight: "1px solid var(--border-subtle)",
                            }}
                          >
                            {key}
                          </td>
                          <td
                            style={{
                              padding: "6px 12px",
                              color: isRedacted ? "#f43f5e" : "var(--text-primary)",
                              fontFamily: "var(--font-mono)",
                              fontWeight: isRedacted ? 600 : 400,
                              wordBreak: "break-all",
                            }}
                          >
                            {String(value)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Query Parameters */}
            {record.query && Object.keys(record.query).length > 0 && (
              <div>
                <div style={{ fontSize: 12, fontWeight: 600, color: "var(--text-primary)", marginBottom: 8 }}>
                  Query Parameters
                </div>
                <div
                  style={{
                    background: "var(--bg-surface)",
                    borderRadius: 6,
                    border: "1px solid var(--border-subtle)",
                    overflow: "hidden",
                  }}
                >
                  <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 11 }}>
                    <tbody>
                      {Object.entries(record.query).map(([key, value], idx) => (
                        <tr
                          key={key}
                          style={{
                            borderBottom: idx === Object.keys(record.query).length - 1 ? "none" : "1px solid var(--border-subtle)",
                          }}
                        >
                          <td
                            style={{
                              padding: "6px 12px",
                              color: "var(--text-secondary)",
                              fontFamily: "var(--font-mono)",
                              width: "35%",
                              borderRight: "1px solid var(--border-subtle)",
                            }}
                          >
                            {key}
                          </td>
                          <td
                            style={{
                              padding: "6px 12px",
                              color: "var(--text-primary)",
                              fontFamily: "var(--font-mono)",
                            }}
                          >
                            {Array.isArray(value) ? value.join(", ") : String(value)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* Request Body */}
            <div>
              <div style={{ fontSize: 12, fontWeight: 600, color: "var(--text-primary)", marginBottom: 8 }}>
                Request Body
              </div>
              <div
                style={{
                  background: "var(--bg-surface)",
                  borderRadius: 6,
                  border: "1px solid var(--border-subtle)",
                  padding: "12px 14px",
                }}
              >
                {record.request.body ? (
                  <pre
                    style={{
                      margin: 0,
                      fontFamily: "var(--font-mono)",
                      fontSize: 11,
                      lineHeight: 1.5,
                      color: "var(--text-primary)",
                      whiteSpace: "pre-wrap",
                      wordBreak: "break-word",
                    }}
                  >
                    {typeof record.request.body === "object"
                      ? JSON.stringify(record.request.body, null, 2)
                      : String(record.request.body)}
                  </pre>
                ) : (
                  <span style={{ fontSize: 11, color: "var(--text-muted)", fontStyle: "italic" }}>
                    No request body submitted.
                  </span>
                )}
              </div>
            </div>
          </div>
        )}

        {activeTab === "simulation" && (
          <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            <div
              style={{
                background: "var(--bg-surface)",
                borderRadius: 6,
                border: "1px solid var(--border-subtle)",
                padding: "14px 16px",
                fontSize: 12,
                display: "flex",
                flexDirection: "column",
                gap: 8,
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between" }}>
                <span style={{ color: "var(--text-muted)" }}>Scenario Active:</span>
                <span style={{ fontWeight: 600, color: "var(--text-primary)" }}>
                  {record.scenarioId || "default"}
                </span>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between" }}>
                <span style={{ color: "var(--text-muted)" }}>Matched Route:</span>
                <span style={{ fontFamily: "var(--font-mono)", color: "var(--accent-teal)" }}>
                  {record.matchedRoute || "None (unmatched)"}
                </span>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between" }}>
                <span style={{ color: "var(--text-muted)" }}>Simulated Latency:</span>
                <span style={{ color: "var(--text-secondary)" }}>
                  {record.simulation?.latency ? `${record.simulation.latency} ms` : "None"}
                </span>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between" }}>
                <span style={{ color: "var(--text-muted)" }}>Failure Injected:</span>
                <span style={{ color: record.simulation?.failed ? "#f43f5e" : "var(--text-secondary)" }}>
                  {record.simulation?.failed ? "Yes" : "No"}
                </span>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between" }}>
                <span style={{ color: "var(--text-muted)" }}>Timed Out:</span>
                <span style={{ color: record.simulation?.timedOut ? "#f59e0b" : "var(--text-secondary)" }}>
                  {record.simulation?.timedOut ? "Yes" : "No"}
                </span>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between" }}>
                <span style={{ color: "var(--text-muted)" }}>Connection Dropped:</span>
                <span style={{ color: record.simulation?.connectionDropped ? "#f43f5e" : "var(--text-secondary)" }}>
                  {record.simulation?.connectionDropped ? "Yes" : "No"}
                </span>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
