import React from "react";
import type { EndpointItem, HttpMethod } from "../../types/playground.js";

interface EndpointExplorerProps {
  endpoints: EndpointItem[];
  selectedEndpointId: string | null;
  onSelectEndpoint: (endpoint: EndpointItem) => void;
}

const methodColorMap: Record<HttpMethod, string> = {
  GET: "var(--method-get)",
  POST: "var(--method-post)",
  PUT: "var(--method-put)",
  PATCH: "var(--method-patch)",
  DELETE: "var(--method-delete)",
  OPTIONS: "var(--method-options)",
};

export const EndpointExplorer: React.FC<EndpointExplorerProps> = ({
  endpoints,
  selectedEndpointId,
  onSelectEndpoint,
}) => {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <div>
        <div
          style={{
            fontSize: 11,
            fontWeight: 700,
            color: "var(--text-muted)",
            textTransform: "uppercase",
            letterSpacing: "0.06em",
            marginBottom: 8,
            padding: "0 8px",
          }}
        >
          Mock Endpoints (Verified M01)
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
          {endpoints.map((ep) => {
            const isSelected = selectedEndpointId === ep.id;
            const methodClass = `badge badge-method-${ep.method.toLowerCase()}`;

            return (
              <button
                key={ep.id}
                onClick={() => onSelectEndpoint(ep)}
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  padding: "8px 10px",
                  borderRadius: 6,
                  background: isSelected ? "var(--bg-active)" : "transparent",
                  border: isSelected
                    ? "1px solid var(--border-medium)"
                    : "1px solid transparent",
                  textAlign: "left",
                  width: "100%",
                }}
                title={ep.description}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 8, overflow: "hidden" }}>
                  <span className={methodClass} style={{ minWidth: 38, justifyContent: "center" }}>
                    {ep.method}
                  </span>
                  <span
                    style={{
                      fontFamily: "var(--font-mono)",
                      fontSize: 12,
                      color: isSelected ? "var(--text-primary)" : "var(--text-secondary)",
                      whiteSpace: "nowrap",
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                    }}
                  >
                    {ep.path}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
