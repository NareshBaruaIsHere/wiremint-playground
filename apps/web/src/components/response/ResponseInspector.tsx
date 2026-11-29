import React, { useState } from "react";
import { Clock, HardDrive, CheckCircle2, AlertTriangle, XCircle, Variable } from "lucide-react";
import type { ResponseData, ResponseTab } from "../../types/playground.js";
import { EmptyState } from "./EmptyState.js";
import { JsonViewer } from "./JsonViewer.js";

interface ResponseInspectorProps {
  response: ResponseData | null;
  isLoading: boolean;
  onExtractVariable?: () => void;
}

export const ResponseInspector: React.FC<ResponseInspectorProps> = ({
  response,
  isLoading,
  onExtractVariable,
}) => {
  const [activeTab, setActiveTab] = useState<ResponseTab>("body");

  if (!response && !isLoading) {
    return <EmptyState />;
  }

  if (isLoading) {
    return (
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          padding: "60px 24px",
          color: "var(--text-muted)",
          gap: 12,
        }}
      >
        <div style={{ color: "var(--accent-teal)" }}>Waiting for response...</div>
      </div>
    );
  }

  if (!response) return null;

  const isSuccess = response.status !== null && response.status >= 200 && response.status < 300;
  const isClientError = response.status !== null && response.status >= 400 && response.status < 500;
  const isServerError = response.status === null || response.status >= 500;

  const statusBg = isSuccess
    ? "rgba(16, 185, 129, 0.15)"
    : isClientError
    ? "rgba(245, 158, 11, 0.15)"
    : "rgba(244, 63, 94, 0.15)";

  const statusColor = isSuccess
    ? "var(--status-success)"
    : isClientError
    ? "var(--status-warning)"
    : "var(--status-error)";

  const formatSize = (bytes: number) => {
    if (bytes === 0) return "0 B";
    if (bytes < 1024) return `${bytes} B`;
    return `${(bytes / 1024).toFixed(1)} KB`;
  };

  const headerEntries = Object.entries(response.headers);

  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100%", padding: "16px 20px" }}>
      {/* Response Metrics Header */}
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: 12,
          paddingBottom: 14,
          borderBottom: "1px solid var(--border-subtle)",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <div
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
              padding: "4px 10px",
              borderRadius: 6,
              background: statusBg,
              color: statusColor,
              fontWeight: 700,
              fontFamily: "var(--font-mono)",
              fontSize: 13,
              border: `1px solid ${statusColor}40`,
            }}
          >
            {isSuccess ? (
              <CheckCircle2 size={15} />
            ) : isClientError ? (
              <AlertTriangle size={15} />
            ) : (
              <XCircle size={15} />
            )}
            <span>
              {response.status ? `${response.status} ${response.statusText}` : "Network Error"}
            </span>
          </div>

          <div
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 5,
              fontSize: 12,
              color: "var(--text-secondary)",
              background: "var(--bg-input)",
              padding: "4px 8px",
              borderRadius: 4,
            }}
            title="Total roundtrip request duration"
          >
            <Clock size={13} color="var(--text-muted)" />
            <span>{response.durationMs} ms</span>
          </div>

          <div
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 5,
              fontSize: 12,
              color: "var(--text-secondary)",
              background: "var(--bg-input)",
              padding: "4px 8px",
              borderRadius: 4,
            }}
            title="Estimated payload transfer size"
          >
            <HardDrive size={13} color="var(--text-muted)" />
            <span>{formatSize(response.sizeBytes)}</span>
          </div>
        </div>

        <span style={{ fontSize: 11, color: "var(--text-dim)", fontFamily: "var(--font-mono)" }}>
          {response.timestamp}
        </span>
      </div>

      {/* Error Alert Banner if Error Occurred */}
      {response.error && (
        <div
          style={{
            margin: "12px 0",
            padding: "10px 14px",
            background: "rgba(244, 63, 94, 0.1)",
            border: "1px solid rgba(244, 63, 94, 0.25)",
            borderRadius: 6,
            color: "var(--status-error)",
            fontSize: 13,
            display: "flex",
            alignItems: "center",
            gap: 8,
          }}
        >
          <XCircle size={16} />
          <span>{response.error}</span>
        </div>
      )}

      {/* Response Navigation Tabs */}
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          borderBottom: "1px solid var(--border-subtle)",
          margin: "12px 0 16px 0",
        }}
      >
        <div style={{ display: "flex", gap: 16 }}>
          <button
            onClick={() => setActiveTab("body")}
            style={{
              padding: "8px 4px",
              fontSize: 13,
              fontWeight: 500,
              color: activeTab === "body" ? "var(--text-primary)" : "var(--text-muted)",
              borderBottom: activeTab === "body" ? "2px solid var(--accent-teal)" : "2px solid transparent",
            }}
          >
            Response Body
          </button>

          <button
            onClick={() => setActiveTab("headers")}
            style={{
              padding: "8px 4px",
              fontSize: 13,
              fontWeight: 500,
              color: activeTab === "headers" ? "var(--text-primary)" : "var(--text-muted)",
              borderBottom: activeTab === "headers" ? "2px solid var(--accent-teal)" : "2px solid transparent",
              display: "flex",
              alignItems: "center",
              gap: 6,
            }}
          >
            <span>Response Headers</span>
            <span style={{ fontSize: 10, background: "var(--bg-input)", color: "var(--text-secondary)", padding: "1px 5px", borderRadius: 8 }}>
              {headerEntries.length}
            </span>
          </button>

          <button
            onClick={() => setActiveTab("raw")}
            style={{
              padding: "8px 4px",
              fontSize: 13,
              fontWeight: 500,
              color: activeTab === "raw" ? "var(--text-primary)" : "var(--text-muted)",
              borderBottom: activeTab === "raw" ? "2px solid var(--accent-teal)" : "2px solid transparent",
            }}
          >
            Raw Text
          </button>
        </div>

        {onExtractVariable && response.data !== null && response.data !== undefined && (
          <button
            type="button"
            onClick={onExtractVariable}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 5,
              fontSize: 12,
              fontWeight: 500,
              color: "var(--accent-teal)",
              background: "var(--accent-teal-soft)",
              border: "1px solid rgba(16, 185, 129, 0.25)",
              padding: "4px 10px",
              borderRadius: 6,
              cursor: "pointer",
              marginBottom: 4,
            }}
            title="Extract value from this JSON response to environment variable"
          >
            <Variable size={13} />
            <span>Extract Variable</span>
          </button>
        )}
      </div>

      {/* Tab Panels */}
      <div style={{ flex: 1, overflowY: "auto" }}>
        {activeTab === "body" && <JsonViewer data={response.data} rawText={response.rawText} />}

        {activeTab === "headers" && (
          <div
            style={{
              background: "var(--bg-surface)",
              border: "1px solid var(--border-subtle)",
              borderRadius: 6,
              overflow: "hidden",
            }}
          >
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
              <thead>
                <tr style={{ background: "var(--bg-input)", borderBottom: "1px solid var(--border-subtle)" }}>
                  <th style={{ textAlign: "left", padding: "8px 12px", color: "var(--text-muted)", fontWeight: 600 }}>Header</th>
                  <th style={{ textAlign: "left", padding: "8px 12px", color: "var(--text-muted)", fontWeight: 600 }}>Value</th>
                </tr>
              </thead>
              <tbody>
                {headerEntries.length === 0 ? (
                  <tr>
                    <td colSpan={2} style={{ padding: "16px 12px", textAlign: "center", color: "var(--text-muted)" }}>
                      No response headers recorded.
                    </td>
                  </tr>
                ) : (
                  headerEntries.map(([k, v]) => (
                    <tr key={k} style={{ borderBottom: "1px solid var(--border-subtle)" }}>
                      <td style={{ padding: "8px 12px", fontFamily: "var(--font-mono)", color: "var(--text-secondary)" }}>
                        {k}
                      </td>
                      <td style={{ padding: "8px 12px", fontFamily: "var(--font-mono)", color: "var(--text-primary)", wordBreak: "break-all" }}>
                        {v}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}

        {activeTab === "raw" && (
          <div
            style={{
              background: "var(--bg-surface)",
              border: "1px solid var(--border-subtle)",
              borderRadius: 6,
              padding: 16,
              fontFamily: "var(--font-mono)",
              fontSize: 12,
              whiteSpace: "pre-wrap",
              wordBreak: "break-all",
              color: "var(--text-secondary)",
            }}
          >
            {response.rawText || "(Empty response payload)"}
          </div>
        )}
      </div>
    </div>
  );
};
