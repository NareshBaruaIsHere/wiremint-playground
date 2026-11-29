import React from "react";
import {
  Layers,
  FolderGit2,
  History,
  Workflow,
  Settings,
  Flame,
  Terminal,
  Split,
} from "lucide-react";
import type { SidebarSection, EndpointItem } from "../../types/playground.js";
import { EndpointExplorer } from "../endpoints/EndpointExplorer.js";

interface SidebarProps {
  activeSection: SidebarSection;
  onSectionChange: (section: SidebarSection) => void;
  endpoints: EndpointItem[];
  selectedEndpointId: string | null;
  onSelectEndpoint: (endpoint: EndpointItem) => void;
  historyCount: number;
  activeScenarioId?: string;
  routesCount?: number;
  collectionsCount?: number;
}

export const Sidebar: React.FC<SidebarProps> = ({
  activeSection,
  onSectionChange,
  endpoints,
  selectedEndpointId,
  onSelectEndpoint,
  historyCount,
  activeScenarioId = "default",
  routesCount,
  collectionsCount,
}) => {
  return (
    <aside className="sidebar">
      {/* Brand Header */}
      <div
        style={{
          padding: "16px 18px",
          borderBottom: "1px solid var(--border-subtle)",
          display: "flex",
          alignItems: "center",
          gap: 12,
        }}
      >
        <div
          style={{
            width: 32,
            height: 32,
            borderRadius: 8,
            background: "linear-gradient(135deg, #10b981 0%, #059669 100%)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            boxShadow: "0 2px 10px rgba(16, 185, 129, 0.3)",
          }}
        >
          <Flame size={18} color="#ffffff" />
        </div>

        <div>
          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <h1 style={{ fontSize: 15, fontWeight: 700, color: "var(--text-primary)", letterSpacing: "-0.01em" }}>
              Wiremint
            </h1>
            <span
              style={{
                fontSize: 10,
                fontWeight: 600,
                color: "var(--accent-teal)",
                background: "var(--accent-teal-soft)",
                padding: "1px 5px",
                borderRadius: 4,
              }}
            >
              PLAYGROUND
            </span>
          </div>
          <p style={{ fontSize: 11, color: "var(--text-muted)" }}>
            TypeScript Mock Studio
          </p>
        </div>
      </div>

      {/* Main Navigation */}
      <div
        style={{
          padding: "14px 12px 10px 12px",
          display: "flex",
          flexDirection: "column",
          gap: 2,
          borderBottom: "1px solid var(--border-subtle)",
        }}
      >
        <button
          onClick={() => onSectionChange("overview")}
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            padding: "8px 10px",
            borderRadius: 6,
            background: activeSection === "overview" ? "var(--bg-active)" : "transparent",
            color: activeSection === "overview" ? "var(--text-primary)" : "var(--text-secondary)",
            fontSize: 13,
            fontWeight: 500,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 9 }}>
            <Terminal size={15} color={activeSection === "overview" ? "var(--accent-teal)" : "var(--text-muted)"} />
            <span>Overview &amp; Studio</span>
          </div>
        </button>

        <button
          onClick={() => onSectionChange("endpoints")}
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            padding: "8px 10px",
            borderRadius: 6,
            background: activeSection === "endpoints" ? "var(--bg-active)" : "transparent",
            color: activeSection === "endpoints" ? "var(--text-primary)" : "var(--text-secondary)",
            fontSize: 13,
            fontWeight: 500,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 9 }}>
            <Layers size={15} color={activeSection === "endpoints" ? "var(--accent-teal)" : "var(--text-muted)"} />
            <span>API Endpoints</span>
          </div>
          <span style={{ fontSize: 11, color: "var(--text-muted)", fontWeight: 600 }}>
            {endpoints.length}
          </span>
        </button>

        <button
          onClick={() => onSectionChange("routes")}
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            padding: "8px 10px",
            borderRadius: 6,
            background: activeSection === "routes" ? "var(--bg-active)" : "transparent",
            color: activeSection === "routes" ? "var(--text-primary)" : "var(--text-secondary)",
            fontSize: 13,
            fontWeight: 500,
            cursor: "pointer",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 9 }}>
            <Split size={15} color={activeSection === "routes" ? "var(--accent-teal)" : "var(--text-muted)"} />
            <span>Route Builder</span>
          </div>
          {routesCount !== undefined && routesCount > 0 && (
            <span
              style={{
                fontSize: 11,
                background: "var(--bg-input)",
                padding: "1px 6px",
                borderRadius: 10,
                color: "var(--accent-teal)",
              }}
            >
              {routesCount}
            </span>
          )}
        </button>

        <button
          onClick={() => onSectionChange("collections")}
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            padding: "8px 10px",
            borderRadius: 6,
            background: activeSection === "collections" ? "var(--bg-active)" : "transparent",
            color: activeSection === "collections" ? "var(--text-primary)" : "var(--text-secondary)",
            fontSize: 13,
            fontWeight: 500,
            cursor: "pointer",
          }}
          title="Manage API Collections and Saved Requests"
        >
          <div style={{ display: "flex", alignItems: "center", gap: 9 }}>
            <FolderGit2 size={15} color={activeSection === "collections" ? "var(--accent-teal)" : "var(--text-muted)"} />
            <span>Collections</span>
          </div>
          {collectionsCount !== undefined && collectionsCount > 0 && (
            <span
              style={{
                fontSize: 11,
                background: "var(--bg-input)",
                padding: "1px 6px",
                borderRadius: 10,
                color: "var(--accent-teal)",
              }}
            >
              {collectionsCount}
            </span>
          )}
        </button>

        <button
          onClick={() => onSectionChange("history")}
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            padding: "8px 10px",
            borderRadius: 6,
            background: activeSection === "history" ? "var(--bg-active)" : "transparent",
            color: activeSection === "history" ? "var(--text-primary)" : "var(--text-secondary)",
            fontSize: 13,
            fontWeight: 500,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 9 }}>
            <History size={15} color={activeSection === "history" ? "var(--accent-teal)" : "var(--text-muted)"} />
            <span>Request History</span>
          </div>
          {historyCount > 0 && (
            <span
              style={{
                fontSize: 11,
                background: "var(--bg-input)",
                padding: "1px 6px",
                borderRadius: 10,
                color: "var(--accent-teal)",
              }}
            >
              {historyCount}
            </span>
          )}
        </button>

        <button
          onClick={() => onSectionChange("scenarios")}
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            padding: "8px 10px",
            borderRadius: 6,
            background: activeSection === "scenarios" ? "var(--bg-active)" : "transparent",
            color: activeSection === "scenarios" ? "var(--text-primary)" : "var(--text-secondary)",
            fontSize: 13,
            fontWeight: 500,
            cursor: "pointer",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 9 }}>
            <Workflow size={15} color={activeSection === "scenarios" ? "var(--accent-teal)" : "var(--text-muted)"} />
            <span>Scenarios</span>
          </div>
          {activeScenarioId && activeScenarioId !== "default" && (
            <span
              style={{
                fontSize: 10,
                fontFamily: "var(--font-mono)",
                background: "var(--accent-teal-soft)",
                color: "var(--accent-teal)",
                padding: "1px 6px",
                borderRadius: 4,
                fontWeight: 600,
              }}
            >
              {activeScenarioId}
            </span>
          )}
        </button>

        <button
          onClick={() => onSectionChange("settings")}
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            padding: "8px 10px",
            borderRadius: 6,
            color: "var(--text-dim)",
            fontSize: 13,
            cursor: "default",
          }}
          title="Playground settings placeholder"
        >
          <div style={{ display: "flex", alignItems: "center", gap: 9 }}>
            <Settings size={15} color="var(--text-dim)" />
            <span>Settings</span>
          </div>
          <span className="badge badge-placeholder">Soon</span>
        </button>
      </div>

      {/* Explorer Area in Sidebar */}
      <div style={{ flex: 1, overflowY: "auto", padding: "14px 12px" }}>
        <EndpointExplorer
          endpoints={endpoints}
          selectedEndpointId={selectedEndpointId}
          onSelectEndpoint={onSelectEndpoint}
        />
      </div>

      {/* Footer Info */}
      <div
        style={{
          padding: "12px 14px",
          borderTop: "1px solid var(--border-subtle)",
          background: "var(--bg-surface)",
          display: "flex",
          flexDirection: "column",
          gap: 4,
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <span style={{ fontSize: 11, color: "var(--text-muted)" }}>Package</span>
          <span style={{ fontSize: 11, color: "var(--text-secondary)", fontFamily: "var(--font-mono)" }}>
            @nareshbarua/wiremint
          </span>
        </div>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <span style={{ fontSize: 11, color: "var(--text-muted)" }}>Target SDK</span>
          <span style={{ fontSize: 11, color: "var(--accent-teal)", fontWeight: 600 }}>v0.1.0</span>
        </div>
      </div>
    </aside>
  );
};
