import React from "react";
import {
  Sliders,
  Timer,
  Zap,
  AlertOctagon,
  Hourglass,
  Unplug,
  RotateCcw,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Power,
} from "lucide-react";
import type { SimulationState } from "../../types/playground.js";

interface NetworkSimulatorProps {
  state: SimulationState;
  onChange: (newState: SimulationState) => void;
  onApply: (stateToApply: SimulationState) => Promise<void>;
  onReset: () => Promise<void>;
  isApplying: boolean;
  feedbackMessage: { type: "success" | "error"; text: string } | null;
  onClose?: () => void;
}

export const NetworkSimulator: React.FC<NetworkSimulatorProps> = ({
  state,
  onChange,
  onApply,
  onReset,
  isApplying,
  feedbackMessage,
}) => {
  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        height: "100%",
        padding: "18px",
        gap: 16,
      }}
    >
      {/* Header */}
      <div>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 4 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <Sliders size={16} color="var(--accent-teal)" />
            <h2 style={{ fontSize: 14, fontWeight: 700, color: "var(--text-primary)" }}>
              Network Simulation
            </h2>
          </div>
          {state.enabled ? (
            <span
              className="badge"
              style={{
                background: "rgba(16, 185, 129, 0.15)",
                color: "var(--accent-teal)",
                border: "1px solid rgba(16, 185, 129, 0.3)",
              }}
            >
              Active
            </span>
          ) : (
            <span className="badge badge-placeholder">Disabled</span>
          )}
        </div>
        <p style={{ fontSize: 12, color: "var(--text-muted)" }}>
          Directly controls Wiremint's <code>SimulationEngine</code> in real-time.
        </p>
      </div>

      {/* Master Enable/Disable Toggle */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          padding: "10px 12px",
          background: "var(--bg-input)",
          border: `1px solid ${state.enabled ? "var(--border-focus)" : "var(--border-subtle)"}`,
          borderRadius: 6,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <Power size={15} color={state.enabled ? "var(--accent-teal)" : "var(--text-muted)"} />
          <span style={{ fontSize: 12, fontWeight: 600, color: "var(--text-primary)" }}>
            Engine Simulation
          </span>
        </div>
        <button
          onClick={() => onChange({ ...state, enabled: !state.enabled })}
          style={{
            background: state.enabled ? "var(--accent-teal)" : "var(--border-medium)",
            color: "#ffffff",
            fontSize: 11,
            fontWeight: 700,
            padding: "4px 10px",
            borderRadius: 12,
            transition: "all 0.2s ease",
          }}
          title="Toggle simulation engine state"
        >
          {state.enabled ? "ENABLED" : "OFF"}
        </button>
      </div>

      {/* Feedback Banner */}
      {feedbackMessage && (
        <div
          style={{
            padding: "8px 12px",
            background:
              feedbackMessage.type === "success"
                ? "rgba(16, 185, 129, 0.12)"
                : "rgba(244, 63, 94, 0.12)",
            border: `1px solid ${
              feedbackMessage.type === "success"
                ? "rgba(16, 185, 129, 0.3)"
                : "rgba(244, 63, 94, 0.3)"
            }`,
            borderRadius: 6,
            display: "flex",
            alignItems: "center",
            gap: 8,
            fontSize: 12,
            color:
              feedbackMessage.type === "success"
                ? "var(--status-success)"
                : "var(--status-error)",
          }}
        >
          {feedbackMessage.type === "success" ? (
            <CheckCircle2 size={14} style={{ flexShrink: 0 }} />
          ) : (
            <AlertCircle size={14} style={{ flexShrink: 0 }} />
          )}
          <span>{feedbackMessage.text}</span>
        </div>
      )}

      {/* Controls List */}
      <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        {/* Latency */}
        <div style={{ display: "flex", flexDirection: "column", gap: 5 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <Timer size={14} color="var(--accent-teal)" />
              <label style={{ fontSize: 12, fontWeight: 600, color: "var(--text-secondary)" }}>
                Fixed Latency
              </label>
            </div>
            <span
              style={{
                fontSize: 12,
                fontFamily: "var(--font-mono)",
                color: state.latencyMs > 0 && state.enabled ? "var(--accent-teal)" : "var(--text-primary)",
                fontWeight: state.latencyMs > 0 && state.enabled ? 700 : 400,
              }}
            >
              {state.latencyMs} ms
            </span>
          </div>
          <input
            type="range"
            min={0}
            max={2000}
            step={50}
            value={state.latencyMs}
            onChange={(e) => onChange({ ...state, latencyMs: Number(e.target.value) })}
            style={{ width: "100%", accentColor: "var(--accent-teal)", cursor: "pointer" }}
          />
          <span style={{ fontSize: 10, color: "var(--text-muted)" }}>
            Awaited before mock handler execution
          </span>
        </div>

        {/* Jitter */}
        <div style={{ display: "flex", flexDirection: "column", gap: 5 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <Zap size={14} color="#38bdf8" />
              <label style={{ fontSize: 12, fontWeight: 600, color: "var(--text-secondary)" }}>
                Latency Jitter
              </label>
            </div>
            <span style={{ fontSize: 12, fontFamily: "var(--font-mono)", color: "var(--text-primary)" }}>
              ± {state.jitterMs} ms
            </span>
          </div>
          <input
            type="range"
            min={0}
            max={500}
            step={10}
            value={state.jitterMs}
            onChange={(e) => onChange({ ...state, jitterMs: Number(e.target.value) })}
            style={{ width: "100%", accentColor: "#38bdf8", cursor: "pointer" }}
          />
          <span style={{ fontSize: 10, color: "var(--text-muted)" }}>
            Random uniform variance added or subtracted
          </span>
        </div>

        {/* Failure Percentage & Status Code */}
        <div style={{ display: "flex", flexDirection: "column", gap: 5 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <AlertOctagon size={14} color="#f43f5e" />
              <label style={{ fontSize: 12, fontWeight: 600, color: "var(--text-secondary)" }}>
                HTTP Failure Rate
              </label>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <select
                value={state.failureStatusCode}
                onChange={(e) => onChange({ ...state, failureStatusCode: Number(e.target.value) })}
                style={{
                  background: "var(--bg-input)",
                  border: "1px solid var(--border-subtle)",
                  borderRadius: 4,
                  fontSize: 11,
                  fontFamily: "var(--font-mono)",
                  padding: "1px 4px",
                  color: "#f43f5e",
                  fontWeight: 600,
                }}
              >
                <option value={500}>500 Error</option>
                <option value={503}>503 Outage</option>
                <option value={502}>502 Bad Gateway</option>
                <option value={429}>429 Rate Limit</option>
              </select>
              <span
                style={{
                  fontSize: 12,
                  fontFamily: "var(--font-mono)",
                  color: state.failureRate > 0 && state.enabled ? "#f43f5e" : "var(--text-primary)",
                  fontWeight: state.failureRate > 0 && state.enabled ? 700 : 400,
                }}
              >
                {state.failureRate} %
              </span>
            </div>
          </div>
          <input
            type="range"
            min={0}
            max={100}
            step={5}
            value={state.failureRate}
            onChange={(e) => onChange({ ...state, failureRate: Number(e.target.value) })}
            style={{ width: "100%", accentColor: "#f43f5e", cursor: "pointer" }}
          />
          <span style={{ fontSize: 10, color: "var(--text-muted)" }}>
            Bypasses handler and returns simulated error payload
          </span>
        </div>

        {/* Timeout */}
        <div style={{ display: "flex", flexDirection: "column", gap: 5 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <Hourglass size={14} color="#f59e0b" />
              <label style={{ fontSize: 12, fontWeight: 600, color: "var(--text-secondary)" }}>
                Timeout Threshold
              </label>
            </div>
            <span style={{ fontSize: 12, fontFamily: "var(--font-mono)", color: "var(--text-primary)" }}>
              {state.timeoutMs} ms
            </span>
          </div>
          <input
            type="range"
            min={100}
            max={5000}
            step={100}
            value={state.timeoutMs}
            onChange={(e) => onChange({ ...state, timeoutMs: Number(e.target.value) })}
            style={{ width: "100%", accentColor: "#f59e0b", cursor: "pointer" }}
          />
          <span style={{ fontSize: 10, color: "var(--text-muted)" }}>
            Triggers HTTP 504 when route handler exceeds threshold (e.g. <code>/api/delayed</code>)
          </span>
        </div>

        {/* Connection Drop */}
        <div style={{ display: "flex", flexDirection: "column", gap: 5 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <Unplug size={14} color="#a855f7" />
              <label style={{ fontSize: 12, fontWeight: 600, color: "var(--text-secondary)" }}>
                Abrupt Connection Drops
              </label>
            </div>
            <span
              style={{
                fontSize: 12,
                fontFamily: "var(--font-mono)",
                color: state.connectionDropRate > 0 && state.enabled ? "#a855f7" : "var(--text-primary)",
                fontWeight: state.connectionDropRate > 0 && state.enabled ? 700 : 400,
              }}
            >
              {state.connectionDropRate} %
            </span>
          </div>
          <input
            type="range"
            min={0}
            max={100}
            step={5}
            value={state.connectionDropRate}
            onChange={(e) => onChange({ ...state, connectionDropRate: Number(e.target.value) })}
            style={{ width: "100%", accentColor: "#a855f7", cursor: "pointer" }}
          />
          <span style={{ fontSize: 10, color: "var(--text-muted)" }}>
            Destroys TCP socket before sending HTTP response
          </span>
        </div>
      </div>

      {/* Action Buttons: Apply & Reset */}
      <div style={{ display: "flex", gap: 8, marginTop: 4 }}>
        <button
          onClick={() => onApply(state)}
          disabled={isApplying}
          style={{
            flex: 1,
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "center",
            gap: 6,
            background: "var(--accent-teal)",
            color: "#ffffff",
            fontWeight: 600,
            fontSize: 12,
            padding: "8px 12px",
            borderRadius: 6,
            boxShadow: "0 2px 6px var(--accent-teal-glow)",
            opacity: isApplying ? 0.7 : 1,
          }}
          title="Apply current simulation parameters to the backend Wiremint instance"
        >
          {isApplying ? <Loader2 size={13} className="spin" /> : <Sliders size={13} />}
          <span>Apply Simulation</span>
        </button>

        <button
          onClick={onReset}
          disabled={isApplying}
          style={{
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "center",
            gap: 6,
            background: "var(--bg-input)",
            border: "1px solid var(--border-subtle)",
            color: "var(--text-secondary)",
            fontSize: 12,
            padding: "8px 12px",
            borderRadius: 6,
          }}
          title="Reset simulation to default disabled baseline"
        >
          <RotateCcw size={13} />
          <span>Reset</span>
        </button>
      </div>

      {/* Quick Presets */}
      <div style={{ marginTop: "auto", borderTop: "1px solid var(--border-subtle)", paddingTop: 14 }}>
        <div style={{ fontSize: 11, fontWeight: 600, color: "var(--text-muted)", marginBottom: 8, textTransform: "uppercase" }}>
          Simulation Presets
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6 }}>
          <button
            onClick={() => {
              const nextState: SimulationState = {
                latencyMs: 0,
                jitterMs: 0,
                failureRate: 0,
                failureStatusCode: 500,
                timeoutMs: 5000,
                connectionDropRate: 0,
                enabled: false,
              };
              onChange(nextState);
              onApply(nextState);
            }}
            style={{
              padding: "6px 8px",
              background: "var(--bg-input)",
              border: "1px solid var(--border-subtle)",
              borderRadius: 4,
              fontSize: 11,
              color: "var(--text-secondary)",
              textAlign: "center",
            }}
          >
            Normal (Clean)
          </button>

          <button
            onClick={() => {
              const nextState: SimulationState = {
                latencyMs: 650,
                jitterMs: 120,
                failureRate: 0,
                failureStatusCode: 500,
                timeoutMs: 5000,
                connectionDropRate: 0,
                enabled: true,
              };
              onChange(nextState);
              onApply(nextState);
            }}
            style={{
              padding: "6px 8px",
              background: "var(--bg-input)",
              border: "1px solid var(--border-subtle)",
              borderRadius: 4,
              fontSize: 11,
              color: "var(--text-secondary)",
              textAlign: "center",
            }}
          >
            Slow Mobile
          </button>

          <button
            onClick={() => {
              const nextState: SimulationState = {
                latencyMs: 200,
                jitterMs: 40,
                failureRate: 20,
                failureStatusCode: 503,
                timeoutMs: 5000,
                connectionDropRate: 5,
                enabled: true,
              };
              onChange(nextState);
              onApply(nextState);
            }}
            style={{
              padding: "6px 8px",
              background: "var(--bg-input)",
              border: "1px solid var(--border-subtle)",
              borderRadius: 4,
              fontSize: 11,
              color: "var(--text-secondary)",
              textAlign: "center",
            }}
          >
            Flaky Network
          </button>

          <button
            onClick={() => {
              const nextState: SimulationState = {
                latencyMs: 50,
                jitterMs: 10,
                failureRate: 100,
                failureStatusCode: 503,
                timeoutMs: 5000,
                connectionDropRate: 0,
                enabled: true,
              };
              onChange(nextState);
              onApply(nextState);
            }}
            style={{
              padding: "6px 8px",
              background: "var(--bg-input)",
              border: "1px solid var(--border-subtle)",
              borderRadius: 4,
              fontSize: 11,
              color: "var(--text-secondary)",
              textAlign: "center",
            }}
          >
            Full Outage (503)
          </button>
        </div>
      </div>
    </div>
  );
};
