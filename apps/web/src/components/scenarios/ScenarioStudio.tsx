import React from "react";
import {
  Workflow,
  CheckCircle2,
  PackageOpen,
  Clock,
  AlertTriangle,
  WifiOff,
  Wrench,
  RotateCcw,
  Sparkles,
  Info,
  ArrowRight,
  Code2,
} from "lucide-react";
import type { ScenarioMetadata } from "../../types/playground.js";

interface ScenarioStudioProps {
  scenarios: ScenarioMetadata[];
  activeScenarioId: string;
  onSelectScenario: (scenarioId: string) => Promise<void>;
  onResetScenario: () => Promise<void>;
  isLoading: boolean;
  onNavigateToRequest?: () => void;
  feedbackMessage?: { type: "success" | "error"; text: string } | null;
}

interface ScenarioCardConfig {
  id: string;
  name: string;
  description: string;
  icon: React.ReactNode;
  badge: string;
  colorScheme: "emerald" | "indigo" | "amber" | "rose" | "cyan" | "slate";
  expectedStatus: string;
  testNote: string;
}

const PREDEFINED_SCENARIOS: ScenarioCardConfig[] = [
  {
    id: "normal",
    name: "Normal / Happy Path",
    description: "Standard successful production responses with healthy payloads and status 200 OK.",
    icon: <CheckCircle2 size={18} color="#10b981" />,
    badge: "200 OK",
    colorScheme: "emerald",
    expectedStatus: "HTTP 200",
    testNote: "GET /api/users returns 3 active developers",
  },
  {
    id: "empty-state",
    name: "Empty State",
    description: "Zero-item responses for collections and search queries to test empty list and onboarding UI states.",
    icon: <PackageOpen size={18} color="#06b6d4" />,
    badge: "200 OK",
    colorScheme: "cyan",
    expectedStatus: "HTTP 200 (Empty)",
    testNote: "GET /api/users returns total: 0 and users: []",
  },
  {
    id: "slow-network",
    name: "Slow Network",
    description: "Realistic slow connection simulation with 800ms - 1200ms processing latency before response delivery.",
    icon: <Clock size={18} color="#f59e0b" />,
    badge: "~1000ms",
    colorScheme: "amber",
    expectedStatus: "HTTP 200 (Delayed)",
    testNote: "GET /api/users delays 1200ms before returning",
  },
  {
    id: "server-error",
    name: "Server Error",
    description: "Simulated internal 500 server failure representing unexpected database crashes or unhandled exceptions.",
    icon: <AlertTriangle size={18} color="#f43f5e" />,
    badge: "500 Error",
    colorScheme: "rose",
    expectedStatus: "HTTP 500",
    testNote: "GET /api/users returns ERR_DB_FAILURE payload",
  },
  {
    id: "offline",
    name: "Offline / Outage",
    description: "Simulated connection outage or service downtime representing client-side or CDN disconnection.",
    icon: <WifiOff size={18} color="#a855f7" />,
    badge: "503 Outage",
    colorScheme: "indigo",
    expectedStatus: "HTTP 503",
    testNote: "GET /api/users returns NETWORK_OFFLINE status",
  },
  {
    id: "maintenance",
    name: "Maintenance Mode",
    description: "Simulated scheduled maintenance outage returning 503 Service Unavailable with Retry-After header.",
    icon: <Wrench size={18} color="#eab308" />,
    badge: "503 Retry-After",
    colorScheme: "amber",
    expectedStatus: "HTTP 503",
    testNote: "Includes Retry-After: 300 header",
  },
];

export const ScenarioStudio: React.FC<ScenarioStudioProps> = ({
  scenarios,
  activeScenarioId,
  onSelectScenario,
  onResetScenario,
  isLoading,
  onNavigateToRequest,
  feedbackMessage,
}) => {
  // Merge registered backend scenarios with presentation configs
  const cards = PREDEFINED_SCENARIOS.map((card) => {
    const backendScenario = scenarios.find((s) => s.id === card.id);
    return {
      ...card,
      name: backendScenario?.name || card.name,
      description: backendScenario?.description || card.description,
      isRegistered: !!backendScenario,
      isActive: activeScenarioId === card.id,
    };
  });

  const activeCard = cards.find((c) => c.isActive) || {
    id: activeScenarioId,
    name: activeScenarioId === "default" ? "Default Baseline" : activeScenarioId,
    description: "Standard application baseline scenario",
    badge: "Default",
    colorScheme: "slate" as const,
  };

  return (
    <div
      style={{
        padding: "24px 28px",
        overflowY: "auto",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        gap: 22,
      }}
    >
      {/* Studio Header */}
      <div
        style={{
          display: "flex",
          alignItems: "flex-start",
          justifyContent: "space-between",
          flexWrap: "wrap",
          gap: 16,
          borderBottom: "1px solid var(--border-subtle)",
          paddingBottom: 18,
        }}
      >
        <div>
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
              <Workflow size={18} color="var(--accent-teal)" />
            </div>
            <div>
              <h2 style={{ fontSize: 18, fontWeight: 700, color: "var(--text-primary)" }}>
                Scenario Studio
              </h2>
              <p style={{ fontSize: 12, color: "var(--text-muted)" }}>
                Dynamically switch between realistic API scenarios to validate frontend error handling, empty states, and resilience.
              </p>
            </div>
          </div>
        </div>

        {/* Global Controls & Active Status Indicator */}
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 8,
              padding: "6px 12px",
              borderRadius: 6,
              background: "var(--bg-card)",
              border: "1px solid var(--border-subtle)",
              fontSize: 12,
            }}
          >
            <span style={{ color: "var(--text-muted)" }}>Active:</span>
            <span
              style={{
                width: 8,
                height: 8,
                borderRadius: "50%",
                background: activeScenarioId === "default" || activeScenarioId === "normal" ? "#10b981" : "#f59e0b",
                boxShadow: "0 0 8px currentColor",
              }}
            />
            <span style={{ fontWeight: 600, color: "var(--text-primary)" }}>
              {activeCard.name}
            </span>
          </div>

          <button
            onClick={onResetScenario}
            disabled={isLoading || activeScenarioId === "default"}
            style={{
              display: "flex",
              alignItems: "center",
              gap: 6,
              padding: "6px 12px",
              borderRadius: 6,
              background: "var(--bg-input)",
              border: "1px solid var(--border-subtle)",
              color: activeScenarioId === "default" ? "var(--text-dim)" : "var(--text-secondary)",
              fontSize: 12,
              fontWeight: 500,
              cursor: activeScenarioId === "default" ? "not-allowed" : "pointer",
            }}
            title="Reset scenario to default baseline"
          >
            <RotateCcw size={13} />
            <span>Reset to Baseline</span>
          </button>
        </div>
      </div>

      {/* Feedback Message */}
      {feedbackMessage && (
        <div
          style={{
            padding: "10px 14px",
            borderRadius: 6,
            fontSize: 12,
            display: "flex",
            alignItems: "center",
            gap: 8,
            background:
              feedbackMessage.type === "success"
                ? "rgba(16, 185, 129, 0.12)"
                : "rgba(244, 63, 94, 0.12)",
            border: `1px solid ${
              feedbackMessage.type === "success"
                ? "rgba(16, 185, 129, 0.3)"
                : "rgba(244, 63, 94, 0.3)"
            }`,
            color: feedbackMessage.type === "success" ? "#10b981" : "#f43f5e",
          }}
        >
          {feedbackMessage.type === "success" ? <CheckCircle2 size={15} /> : <AlertTriangle size={15} />}
          <span>{feedbackMessage.text}</span>
        </div>
      )}

      {/* Scenario Grid */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fill, minmax(320px, 1fr))",
          gap: 16,
        }}
      >
        {cards.map((card) => {
          const isActive = card.isActive;

          return (
            <div
              key={card.id}
              style={{
                background: isActive ? "rgba(16, 185, 129, 0.05)" : "var(--bg-card)",
                border: isActive
                  ? "1px solid rgba(16, 185, 129, 0.5)"
                  : "1px solid var(--border-subtle)",
                borderRadius: 8,
                padding: "16px 18px",
                display: "flex",
                flexDirection: "column",
                justifyContent: "space-between",
                gap: 14,
                boxShadow: isActive ? "0 0 15px rgba(16, 185, 129, 0.1)" : "none",
                transition: "all 0.15s ease",
              }}
            >
              <div>
                {/* Header row: Icon, Name, Badge */}
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    marginBottom: 8,
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <div
                      style={{
                        padding: 6,
                        borderRadius: 6,
                        background: "var(--bg-surface)",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                      }}
                    >
                      {card.icon}
                    </div>
                    <div>
                      <h3
                        style={{
                          fontSize: 14,
                          fontWeight: 600,
                          color: "var(--text-primary)",
                          margin: 0,
                        }}
                      >
                        {card.name}
                      </h3>
                      <span
                        style={{
                          fontSize: 10,
                          color: "var(--text-muted)",
                          fontFamily: "var(--font-mono)",
                        }}
                      >
                        id: {card.id}
                      </span>
                    </div>
                  </div>

                  <span
                    style={{
                      fontSize: 11,
                      fontWeight: 600,
                      padding: "2px 8px",
                      borderRadius: 4,
                      background: "var(--bg-input)",
                      color: "var(--text-secondary)",
                      border: "1px solid var(--border-subtle)",
                    }}
                  >
                    {card.badge}
                  </span>
                </div>

                {/* Description */}
                <p
                  style={{
                    fontSize: 12,
                    color: "var(--text-secondary)",
                    lineHeight: 1.45,
                    marginBottom: 10,
                  }}
                >
                  {card.description}
                </p>

                {/* Behavior note */}
                <div
                  style={{
                    fontSize: 11,
                    color: "var(--text-muted)",
                    background: "var(--bg-surface)",
                    padding: "6px 10px",
                    borderRadius: 4,
                    display: "flex",
                    alignItems: "center",
                    gap: 6,
                  }}
                >
                  <Sparkles size={12} color="var(--accent-teal)" />
                  <span>{card.testNote}</span>
                </div>
              </div>

              {/* Action row */}
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  paddingTop: 10,
                  borderTop: "1px solid var(--border-subtle)",
                }}
              >
                {isActive ? (
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 6,
                      fontSize: 12,
                      fontWeight: 600,
                      color: "var(--accent-teal)",
                    }}
                  >
                    <CheckCircle2 size={14} />
                    <span>Currently Active</span>
                  </div>
                ) : (
                  <button
                    onClick={() => onSelectScenario(card.id)}
                    disabled={isLoading}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 6,
                      padding: "6px 14px",
                      borderRadius: 6,
                      background: "var(--bg-input)",
                      border: "1px solid var(--border-subtle)",
                      color: "var(--text-primary)",
                      fontSize: 12,
                      fontWeight: 500,
                      cursor: "pointer",
                      transition: "all 0.15s ease",
                    }}
                  >
                    <span>Activate Scenario</span>
                    <ArrowRight size={13} />
                  </button>
                )}

                {onNavigateToRequest && (
                  <button
                    onClick={onNavigateToRequest}
                    style={{
                      background: "transparent",
                      border: "none",
                      color: "var(--text-muted)",
                      fontSize: 11,
                      cursor: "pointer",
                      textDecoration: "underline",
                    }}
                  >
                    Test in Workbench
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Educational Banner: Request-Scoped Scenarios & Multi-User Isolation */}
      <div
        style={{
          background: "var(--bg-card)",
          border: "1px solid var(--border-subtle)",
          borderRadius: 8,
          padding: "16px 20px",
          display: "flex",
          flexDirection: "column",
          gap: 12,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <Info size={16} color="var(--accent-teal)" />
          <h4 style={{ fontSize: 13, fontWeight: 600, color: "var(--text-primary)", margin: 0 }}>
            Request-Scoped Scenario Overrides vs Global State
          </h4>
        </div>

        <p style={{ fontSize: 12, color: "var(--text-secondary)", lineHeight: 1.5, margin: 0 }}>
          In addition to setting the globally active scenario on the backend instance, Wiremint supports safe request-scoped overrides.
          This allows individual tests or frontend client tabs to request specific scenarios without mutating global state for other users or parallel tests.
        </p>

        <div
          style={{
            display: "grid",
            gridTemplateColumns: "1fr 1fr",
            gap: 12,
            marginTop: 4,
          }}
        >
          <div
            style={{
              background: "var(--bg-surface)",
              borderRadius: 6,
              padding: "10px 14px",
              border: "1px solid var(--border-subtle)",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 4 }}>
              <Code2 size={13} color="var(--accent-teal)" />
              <span style={{ fontSize: 11, fontWeight: 600, color: "var(--text-primary)" }}>
                Via Custom Header (Precedence 1)
              </span>
            </div>
            <code
              style={{
                fontSize: 11,
                fontFamily: "var(--font-mono)",
                color: "var(--text-secondary)",
                display: "block",
              }}
            >
              x-wiremint-scenario: empty-state
            </code>
          </div>

          <div
            style={{
              background: "var(--bg-surface)",
              borderRadius: 6,
              padding: "10px 14px",
              border: "1px solid var(--border-subtle)",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 4 }}>
              <Code2 size={13} color="var(--accent-teal)" />
              <span style={{ fontSize: 11, fontWeight: 600, color: "var(--text-primary)" }}>
                Via Query Parameter (Precedence 2)
              </span>
            </div>
            <code
              style={{
                fontSize: 11,
                fontFamily: "var(--font-mono)",
                color: "var(--text-secondary)",
                display: "block",
              }}
            >
              /api/users?__scenario=slow-network
            </code>
          </div>
        </div>
      </div>
    </div>
  );
};
