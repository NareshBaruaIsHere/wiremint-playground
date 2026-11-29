import React, { useState, useMemo } from "react";
import { Send, Loader2, KeyRound, Bookmark, AlertTriangle, CheckCircle2 } from "lucide-react";
import type { HttpMethod, RequestConfig, RequestTab } from "../../types/playground.js";
import { KeyValueEditor } from "./KeyValueEditor.js";
import { BodyEditor } from "./BodyEditor.js";
import { interpolateClientString } from "../../utils/interpolation.js";
import { buildApiUrl } from "../../config.js";

interface RequestBuilderProps {
  config: RequestConfig;
  onChange: (cfg: RequestConfig) => void;
  onSend: () => void;
  isLoading: boolean;
  onSaveRequest?: () => void;
  activeEnvironmentVariables?: Record<string, string>;
  activeEnvironmentName?: string;
}

const HTTP_METHODS: HttpMethod[] = ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"];

export const RequestBuilder: React.FC<RequestBuilderProps> = ({
  config,
  onChange,
  onSend,
  isLoading,
  onSaveRequest,
  activeEnvironmentVariables = {},
  activeEnvironmentName = "Local",
}) => {
  const [activeTab, setActiveTab] = useState<RequestTab>("params");

  const handleMethodChange = (method: HttpMethod) => {
    onChange({ ...config, method });
  };

  const handleUrlChange = (url: string) => {
    onChange({ ...config, url });
  };

  const enabledParamsCount = config.params.filter((p) => p.enabled && p.key.trim()).length;
  const enabledHeadersCount = config.headers.filter((h) => h.enabled && h.key.trim()).length;

  // Real-time template variable preview
  const urlInterpolation = useMemo(() => {
    if (!config.url || !config.url.includes("{{")) return null;
    return interpolateClientString(config.url, activeEnvironmentVariables);
  }, [config.url, activeEnvironmentVariables]);

  return (
    <div
      style={{
        background: "var(--bg-surface)",
        borderBottom: "1px solid var(--border-subtle)",
        display: "flex",
        flexDirection: "column",
      }}
    >
      {/* Top Request Bar: Method + URL + Save + Send Button */}
      <div
        style={{
          padding: "16px 20px 12px 20px",
          display: "flex",
          gap: 10,
          alignItems: "center",
        }}
      >
        <div style={{ position: "relative" }}>
          <select
            value={config.method}
            onChange={(e) => handleMethodChange(e.target.value as HttpMethod)}
            style={{
              appearance: "none",
              background: "var(--bg-input)",
              border: "1px solid var(--border-subtle)",
              borderRadius: 6,
              padding: "10px 32px 10px 14px",
              fontFamily: "var(--font-mono)",
              fontSize: 13,
              fontWeight: 700,
              cursor: "pointer",
              color: `var(--method-${config.method.toLowerCase()})`,
            }}
          >
            {HTTP_METHODS.map((m) => (
              <option key={m} value={m} style={{ background: "var(--bg-panel)", color: "var(--text-primary)" }}>
                {m}
              </option>
            ))}
          </select>
          <span
            style={{
              position: "absolute",
              right: 12,
              top: "50%",
              transform: "translateY(-50%)",
              pointerEvents: "none",
              fontSize: 10,
              color: "var(--text-muted)",
            }}
          >
            ▼
          </span>
        </div>

        <div style={{ flex: 1, position: "relative" }}>
          <input
            type="text"
            value={config.url}
            onChange={(e) => handleUrlChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
                onSend();
              }
            }}
            placeholder={buildApiUrl("/api/health")}
            style={{
              width: "100%",
              background: "var(--bg-input)",
              border: "1px solid var(--border-subtle)",
              borderRadius: 6,
              padding: "10px 14px",
              fontFamily: "var(--font-mono)",
              fontSize: 13,
              color: "var(--text-primary)",
            }}
          />
        </div>

        {onSaveRequest && (
          <button
            type="button"
            onClick={onSaveRequest}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
              background: "var(--bg-input)",
              color: "var(--text-secondary)",
              border: "1px solid var(--border-subtle)",
              fontWeight: 500,
              fontSize: 13,
              padding: "10px 14px",
              borderRadius: 6,
              cursor: "pointer",
              transition: "all 0.15s ease",
            }}
            title="Save Request to Collection"
          >
            <Bookmark size={14} color="var(--accent-teal)" />
            <span>Save</span>
          </button>
        )}

        <button
          onClick={onSend}
          disabled={isLoading || !config.url.trim()}
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 8,
            background: "var(--accent-teal)",
            color: "#ffffff",
            fontWeight: 600,
            fontSize: 13,
            padding: "10px 20px",
            borderRadius: 6,
            boxShadow: "0 2px 8px var(--accent-teal-glow)",
            opacity: isLoading || !config.url.trim() ? 0.6 : 1,
          }}
          title="Send Request (Ctrl + Enter)"
        >
          {isLoading ? (
            <>
              <Loader2 size={15} className="spin" style={{ animation: "spin 1s linear infinite" }} />
              <span>Sending...</span>
            </>
          ) : (
            <>
              <Send size={15} />
              <span>Send</span>
            </>
          )}
        </button>
      </div>

      {/* Resolved URL Preview Banner when variables are detected */}
      {urlInterpolation && (
        <div
          style={{
            margin: "0 20px 10px 20px",
            padding: "6px 12px",
            borderRadius: 6,
            background: urlInterpolation.missingVariables.length > 0 ? "rgba(244, 63, 94, 0.08)" : "rgba(16, 185, 129, 0.08)",
            border: `1px solid ${urlInterpolation.missingVariables.length > 0 ? "rgba(244, 63, 94, 0.25)" : "rgba(16, 185, 129, 0.25)"}`,
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            fontSize: 12,
            fontFamily: "var(--font-mono)",
            gap: 12,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 6, overflow: "hidden" }}>
            <span style={{ color: "var(--text-muted)", fontSize: 11, fontFamily: "var(--font-sans)", whiteSpace: "nowrap" }}>
              Resolved ({activeEnvironmentName}):
            </span>
            <span style={{ color: "var(--text-primary)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
              {urlInterpolation.resolved}
            </span>
          </div>

          {urlInterpolation.missingVariables.length > 0 ? (
            <div style={{ display: "flex", alignItems: "center", gap: 4, color: "var(--status-error)", flexShrink: 0 }}>
              <AlertTriangle size={13} />
              <span style={{ fontSize: 11, fontFamily: "var(--font-sans)" }}>
                Missing: {urlInterpolation.missingVariables.map((v) => `{{${v}}}`).join(", ")}
              </span>
            </div>
          ) : (
            <div style={{ display: "flex", alignItems: "center", gap: 4, color: "var(--status-success)", flexShrink: 0 }}>
              <CheckCircle2 size={13} />
              <span style={{ fontSize: 11, fontFamily: "var(--font-sans)" }}>All variables resolved</span>
            </div>
          )}
        </div>
      )}

      {/* Tabs Row */}
      <div
        style={{
          display: "flex",
          borderBottom: "1px solid var(--border-subtle)",
          padding: "0 20px",
          gap: 16,
        }}
      >
        <button
          onClick={() => setActiveTab("params")}
          style={{
            padding: "8px 4px",
            fontSize: 13,
            fontWeight: 500,
            color: activeTab === "params" ? "var(--text-primary)" : "var(--text-muted)",
            borderBottom: activeTab === "params" ? "2px solid var(--accent-teal)" : "2px solid transparent",
            display: "flex",
            alignItems: "center",
            gap: 6,
          }}
        >
          <span>Params</span>
          {enabledParamsCount > 0 && (
            <span style={{ fontSize: 10, background: "var(--accent-teal-soft)", color: "var(--accent-teal)", padding: "1px 5px", borderRadius: 8 }}>
              {enabledParamsCount}
            </span>
          )}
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
          <span>Headers</span>
          {enabledHeadersCount > 0 && (
            <span style={{ fontSize: 10, background: "var(--accent-teal-soft)", color: "var(--accent-teal)", padding: "1px 5px", borderRadius: 8 }}>
              {enabledHeadersCount}
            </span>
          )}
        </button>

        <button
          onClick={() => setActiveTab("body")}
          style={{
            padding: "8px 4px",
            fontSize: 13,
            fontWeight: 500,
            color: activeTab === "body" ? "var(--text-primary)" : "var(--text-muted)",
            borderBottom: activeTab === "body" ? "2px solid var(--accent-teal)" : "2px solid transparent",
            display: "flex",
            alignItems: "center",
            gap: 6,
          }}
        >
          <span>Body</span>
          {config.body.trim() && (
            <span style={{ width: 6, height: 6, borderRadius: "50%", background: "var(--accent-teal)" }} />
          )}
        </button>

        <button
          onClick={() => setActiveTab("auth")}
          style={{
            padding: "8px 4px",
            fontSize: 13,
            fontWeight: 500,
            color: activeTab === "auth" ? "var(--text-primary)" : "var(--text-muted)",
            borderBottom: activeTab === "auth" ? "2px solid var(--accent-teal)" : "2px solid transparent",
            display: "flex",
            alignItems: "center",
            gap: 6,
          }}
        >
          <span>Auth</span>
          <span className="badge badge-placeholder">M03</span>
        </button>
      </div>

      {/* Tab Content Panel */}
      <div style={{ padding: "16px 20px", background: "var(--bg-canvas)", borderBottom: "1px solid var(--border-subtle)" }}>
        {activeTab === "params" && (
          <KeyValueEditor
            pairs={config.params}
            onChange={(params) => onChange({ ...config, params })}
            keyPlaceholder="Parameter Name"
            valuePlaceholder="Value"
          />
        )}

        {activeTab === "headers" && (
          <KeyValueEditor
            pairs={config.headers}
            onChange={(headers) => onChange({ ...config, headers })}
            keyPlaceholder="Header Name"
            valuePlaceholder="Header Value"
          />
        )}

        {activeTab === "body" && (
          <BodyEditor
            value={config.body}
            onChange={(body) => onChange({ ...config, body })}
            disabled={config.method === "GET" || config.method === "OPTIONS"}
          />
        )}

        {activeTab === "auth" && (
          <div
            style={{
              padding: "20px",
              background: "var(--bg-surface)",
              borderRadius: 6,
              border: "1px dashed var(--border-medium)",
              display: "flex",
              alignItems: "center",
              gap: 12,
            }}
          >
            <KeyRound size={24} color="var(--text-muted)" />
            <div>
              <div style={{ fontSize: 13, fontWeight: 600, color: "var(--text-primary)", marginBottom: 2 }}>
                Authentication Simulation (Placeholder)
              </div>
              <p style={{ fontSize: 12, color: "var(--text-secondary)", margin: 0 }}>
                Wiremint supports authorization middleware (`Bearer`, `Basic`, `ApiKey`). In M03, full interactive token configuration will be wired here. For now, you can pass an `Authorization` header manually in the Headers tab.
              </p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
