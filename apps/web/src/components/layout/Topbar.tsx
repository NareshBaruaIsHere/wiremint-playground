import React from "react";
import { Server, Activity, Sliders, ExternalLink, Workflow, Globe, Settings2 } from "lucide-react";
import type { Environment } from "../../types/playground";
import { API_BASE_URL } from "../../config.js";

interface TopbarProps {
  baseUrl: string;
  onBaseUrlChange: (url: string) => void;
  isBackendHealthy: boolean | null;
  onToggleSimulator?: () => void;
  isSimulatorOpen?: boolean;
  activeScenarioId?: string;
  onOpenScenarios?: () => void;
  environments?: Environment[];
  activeEnvironmentId?: string;
  onSelectEnvironment?: (id: string) => void;
  onOpenEnvironmentManager?: () => void;
}

export const Topbar: React.FC<TopbarProps> = ({
  baseUrl,
  onBaseUrlChange,
  isBackendHealthy,
  onToggleSimulator,
  isSimulatorOpen,
  activeScenarioId,
  onOpenScenarios,
  environments = [],
  activeEnvironmentId,
  onSelectEnvironment,
  onOpenEnvironmentManager,
}) => {
  const activeEnv = environments.find((e) => e.id === activeEnvironmentId) || environments[0];

  return (
    <header
      style={{
        height: 56,
        minHeight: 56,
        background: "var(--bg-surface)",
        borderBottom: "1px solid var(--border-subtle)",
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        padding: "0 20px",
        gap: 16,
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <div
            style={{
              width: 8,
              height: 8,
              borderRadius: "50%",
              background:
                isBackendHealthy === true
                  ? "var(--status-success)"
                  : isBackendHealthy === false
                  ? "var(--status-error)"
                  : "var(--status-warning)",
              boxShadow:
                isBackendHealthy === true
                  ? "0 0 8px var(--status-success)"
                  : "none",
            }}
          />
          <span style={{ fontSize: 13, color: "var(--text-secondary)", fontWeight: 500 }}>
            Backend:
          </span>
        </div>

        <div
          style={{
            display: "flex",
            alignItems: "center",
            background: "var(--bg-input)",
            border: "1px solid var(--border-subtle)",
            borderRadius: 6,
            padding: "4px 10px",
            gap: 8,
          }}
        >
          <Server size={14} color="var(--text-muted)" />
          <input
            type="text"
            value={baseUrl}
            onChange={(e) => onBaseUrlChange(e.target.value)}
            style={{
              background: "transparent",
              border: "none",
              color: "var(--text-primary)",
              fontFamily: "var(--font-mono)",
              fontSize: 13,
              width: 220,
              outline: "none",
            }}
            placeholder={API_BASE_URL || "(same-origin)"}
            title="Backend Base Target URL"
          />
        </div>

        {/* Environment Selector */}
        {environments.length > 0 && onSelectEnvironment && (
          <div
            style={{
              display: "flex",
              alignItems: "center",
              background: "var(--bg-input)",
              border: "1px solid var(--border-subtle)",
              borderRadius: 6,
              padding: "2px 8px",
              gap: 6,
            }}
          >
            <Globe size={13} color="var(--accent-teal)" />
            <select
              value={activeEnvironmentId}
              onChange={(e) => onSelectEnvironment(e.target.value)}
              style={{
                background: "transparent",
                border: "none",
                color: "var(--text-primary)",
                fontSize: 12,
                fontWeight: 500,
                outline: "none",
                cursor: "pointer",
                padding: "2px 0",
              }}
              title="Switch active environment"
            >
              {environments.map((env) => (
                <option key={env.id} value={env.id} style={{ background: "#181a1f", color: "#e2e8f0" }}>
                  {env.name}
                </option>
              ))}
            </select>
            {onOpenEnvironmentManager && (
              <button
                type="button"
                onClick={onOpenEnvironmentManager}
                style={{
                  background: "transparent",
                  border: "none",
                  color: "var(--text-muted)",
                  padding: 2,
                  display: "flex",
                  alignItems: "center",
                  cursor: "pointer",
                }}
                title="Manage Environments"
              >
                <Settings2 size={13} />
              </button>
            )}
          </div>
        )}
      </div>

      <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
        <a
          href="https://itsnaresh.me/wiremint/"
          target="_blank"
          rel="noreferrer"
          style={{
            display: "flex",
            alignItems: "center",
            gap: 6,
            color: "var(--text-secondary)",
            fontSize: 13,
            textDecoration: "none",
            padding: "6px 10px",
            borderRadius: 6,
          }}
          title="Open official Wiremint documentation"
        >
          <span>Docs</span>
          <ExternalLink size={13} />
        </a>

        {activeScenarioId && onOpenScenarios && (
          <button
            onClick={onOpenScenarios}
            style={{
              display: "flex",
              alignItems: "center",
              gap: 6,
              background: "var(--bg-input)",
              border: "1px solid var(--border-subtle)",
              padding: "6px 12px",
              borderRadius: 6,
              color: "var(--text-primary)",
              fontSize: 12,
              cursor: "pointer",
            }}
            title="Click to open Scenario Studio"
          >
            <Workflow size={13} color="var(--accent-teal)" />
            <span>
              Scenario:{" "}
              <strong style={{ color: activeScenarioId !== "default" ? "var(--accent-teal)" : "var(--text-primary)" }}>
                {activeScenarioId}
              </strong>
            </span>
          </button>
        )}

        {onToggleSimulator && (
          <button
            onClick={onToggleSimulator}
            style={{
              display: "flex",
              alignItems: "center",
              gap: 6,
              background: isSimulatorOpen ? "var(--bg-active)" : "var(--bg-input)",
              border: `1px solid ${isSimulatorOpen ? "var(--border-medium)" : "var(--border-subtle)"}`,
              padding: "6px 12px",
              borderRadius: 6,
              color: isSimulatorOpen ? "var(--text-primary)" : "var(--text-secondary)",
              fontSize: 13,
            }}
          >
            <Sliders size={14} color="var(--accent-teal)" />
            <span>Simulation Panel</span>
          </button>
        )}
      </div>
    </header>
  );
};
