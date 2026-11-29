import React, { useState, useMemo } from "react";
import { Variable, X, AlertTriangle, CheckCircle2, Lock, Loader2 } from "lucide-react";
import type { Environment, ExtractVariableInput } from "../../types/playground.js";
import { extractJsonValueClient } from "../../utils/interpolation.js";

interface ExtractVariableModalProps {
  isOpen: boolean;
  onClose: () => void;
  responseBody: unknown;
  environments: Environment[];
  activeEnvironmentId: string;
  onExtractVariable: (input: ExtractVariableInput) => Promise<void>;
}

export const ExtractVariableModal: React.FC<ExtractVariableModalProps> = ({
  isOpen,
  onClose,
  responseBody,
  environments,
  activeEnvironmentId,
  onExtractVariable,
}) => {
  const [targetEnvId, setTargetEnvId] = useState<string>(activeEnvironmentId);
  const [variableName, setVariableName] = useState("");
  const [jsonPath, setJsonPath] = useState("");
  const [isSecret, setIsSecret] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Compute live extracted value client-side
  const livePreview = useMemo(() => {
    if (!jsonPath.trim() || responseBody === undefined || responseBody === null) {
      return { found: false, value: null };
    }
    const val = extractJsonValueClient(responseBody, jsonPath.trim());
    if (val === undefined) {
      return { found: false, value: null };
    }
    const str = typeof val === "object" && val !== null ? JSON.stringify(val) : String(val);
    return { found: true, value: str };
  }, [responseBody, jsonPath]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!variableName.trim()) {
      setError("Variable name is required (e.g. authToken)");
      return;
    }
    if (!jsonPath.trim()) {
      setError("JSON path expression is required (e.g. data.token)");
      return;
    }
    if (!livePreview.found) {
      setError(`Path '${jsonPath}' did not resolve to any property in the response`);
      return;
    }

    setIsSubmitting(true);
    setError(null);
    try {
      await onExtractVariable({
        environmentId: targetEnvId,
        variableName: variableName.trim(),
        jsonPath: jsonPath.trim(),
        responseBody,
        isSecret,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      style={{
        position: "fixed",
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        backgroundColor: "rgba(0, 0, 0, 0.75)",
        backdropFilter: "blur(4px)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        zIndex: 1000,
        padding: 20,
      }}
    >
      <div
        style={{
          width: "100%",
          maxWidth: 480,
          backgroundColor: "var(--bg-surface)",
          border: "1px solid var(--border-subtle)",
          borderRadius: 12,
          boxShadow: "0 20px 40px rgba(0, 0, 0, 0.5)",
          display: "flex",
          flexDirection: "column",
          overflow: "hidden",
        }}
      >
        {/* Header */}
        <div
          style={{
            padding: "16px 20px",
            borderBottom: "1px solid var(--border-subtle)",
            backgroundColor: "var(--bg-panel)",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <div
              style={{
                width: 32,
                height: 32,
                borderRadius: 6,
                backgroundColor: "rgba(245, 158, 11, 0.12)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                color: "var(--status-warning)",
              }}
            >
              <Variable size={16} />
            </div>
            <div>
              <h3 style={{ fontSize: 14, fontWeight: 700, color: "var(--text-primary)", margin: 0 }}>
                Extract Value to Variable
              </h3>
              <p style={{ fontSize: 11, color: "var(--text-muted)", margin: 0 }}>
                Chain response values into environment variables
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            style={{
              padding: 4,
              color: "var(--text-muted)",
              background: "transparent",
              border: "none",
              borderRadius: 4,
              display: "flex",
              alignItems: "center",
              cursor: "pointer",
            }}
          >
            <X size={16} />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} style={{ padding: 20, display: "flex", flexDirection: "column", gap: 14 }}>
          {error && (
            <div
              style={{
                padding: "8px 12px",
                backgroundColor: "rgba(244, 63, 94, 0.12)",
                border: "1px solid rgba(244, 63, 94, 0.3)",
                borderRadius: 6,
                fontSize: 12,
                color: "var(--status-error)",
                display: "flex",
                alignItems: "center",
                gap: 8,
              }}
            >
              <AlertTriangle size={14} style={{ flexShrink: 0 }} />
              <span>{error}</span>
            </div>
          )}

          {/* JSON Path Input */}
          <div>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 4 }}>
              <label style={{ fontSize: 11, fontWeight: 600, color: "var(--text-secondary)" }}>
                JSON Path <span style={{ color: "var(--status-error)" }}>*</span>
              </label>
              <span style={{ fontSize: 10, fontFamily: "var(--font-mono)", color: "var(--text-muted)" }}>
                e.g. data.token or users[0].id
              </span>
            </div>
            <input
              type="text"
              value={jsonPath}
              onChange={(e) => setJsonPath(e.target.value)}
              placeholder="e.g. token or data.user.id"
              autoFocus
              required
              style={{
                width: "100%",
                padding: "8px 12px",
                backgroundColor: "var(--bg-input)",
                border: "1px solid var(--border-subtle)",
                borderRadius: 6,
                color: "var(--text-primary)",
                fontFamily: "var(--font-mono)",
                fontSize: 12,
                outline: "none",
              }}
            />
          </div>

          {/* Live Extracted Value Preview */}
          <div
            style={{
              padding: "10px 14px",
              backgroundColor: "var(--bg-panel)",
              border: "1px solid var(--border-subtle)",
              borderRadius: 6,
              display: "flex",
              flexDirection: "column",
              gap: 4,
            }}
          >
            <span style={{ fontSize: 10, fontWeight: 700, color: "var(--text-muted)", textTransform: "uppercase", letterSpacing: "0.03em" }}>
              Live Extracted Value Preview
            </span>
            {jsonPath.trim() ? (
              livePreview.found ? (
                <div
                  style={{
                    fontSize: 12,
                    fontFamily: "var(--font-mono)",
                    color: "var(--accent-teal)",
                    backgroundColor: "rgba(16, 185, 129, 0.1)",
                    border: "1px solid rgba(16, 185, 129, 0.25)",
                    padding: "4px 8px",
                    borderRadius: 4,
                    wordBreak: "break-all",
                  }}
                >
                  {isSecret ? "••••••••••••••••" : livePreview.value}
                </div>
              ) : (
                <div style={{ fontSize: 11, fontFamily: "var(--font-mono)", color: "var(--text-muted)", fontStyle: "italic" }}>
                  No match found at path "{jsonPath}"
                </div>
              )
            ) : (
              <div style={{ fontSize: 11, color: "var(--text-muted)", fontStyle: "italic" }}>
                Enter a JSON path expression above to preview the resolved value
              </div>
            )}
          </div>

          {/* Target Variable Name */}
          <div>
            <label style={{ display: "block", fontSize: 11, fontWeight: 600, color: "var(--text-secondary)", marginBottom: 4 }}>
              Target Variable Name <span style={{ color: "var(--status-error)" }}>*</span>
            </label>
            <input
              type="text"
              value={variableName}
              onChange={(e) => setVariableName(e.target.value)}
              placeholder="e.g. authToken or currentUserId"
              required
              style={{
                width: "100%",
                padding: "8px 12px",
                backgroundColor: "var(--bg-input)",
                border: "1px solid var(--border-subtle)",
                borderRadius: 6,
                color: "var(--text-primary)",
                fontFamily: "var(--font-mono)",
                fontSize: 12,
                outline: "none",
              }}
            />
          </div>

          {/* Target Environment */}
          <div>
            <label style={{ display: "block", fontSize: 11, fontWeight: 600, color: "var(--text-secondary)", marginBottom: 4 }}>
              Target Environment
            </label>
            <select
              value={targetEnvId}
              onChange={(e) => setTargetEnvId(e.target.value)}
              style={{
                width: "100%",
                padding: "8px 12px",
                backgroundColor: "var(--bg-input)",
                border: "1px solid var(--border-subtle)",
                borderRadius: 6,
                color: "var(--text-primary)",
                fontSize: 12,
                outline: "none",
                cursor: "pointer",
              }}
            >
              {environments.map((env) => (
                <option key={env.id} value={env.id} style={{ backgroundColor: "#131b2e" }}>
                  {env.name} {env.id === activeEnvironmentId ? "(Active)" : ""}
                </option>
              ))}
            </select>
          </div>

          {/* Mask as secret toggle */}
          <div style={{ display: "flex", alignItems: "center", gap: 8, paddingTop: 2 }}>
            <input
              type="checkbox"
              id="extract-secret"
              checked={isSecret}
              onChange={(e) => setIsSecret(e.target.checked)}
              style={{ cursor: "pointer" }}
            />
            <label htmlFor="extract-secret" style={{ fontSize: 12, color: "var(--text-secondary)", cursor: "pointer" }}>
              Mask as secret variable (redacted in UI logs and exports)
            </label>
          </div>

          {/* Actions */}
          <div style={{ display: "flex", alignItems: "center", justifyContent: "flex-end", gap: 10, paddingTop: 6 }}>
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              style={{
                padding: "7px 14px",
                fontSize: 12,
                color: "var(--text-muted)",
                background: "transparent",
                border: "none",
                borderRadius: 6,
                cursor: "pointer",
              }}
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting || !livePreview.found}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 6,
                padding: "7px 16px",
                fontSize: 12,
                fontWeight: 600,
                color: "#ffffff",
                backgroundColor: "var(--accent-teal)",
                border: "none",
                borderRadius: 6,
                cursor: isSubmitting || !livePreview.found ? "not-allowed" : "pointer",
                boxShadow: "0 2px 8px var(--accent-teal-glow)",
                opacity: isSubmitting || !livePreview.found ? 0.6 : 1,
              }}
            >
              {isSubmitting ? (
                <>
                  <Loader2 size={13} style={{ animation: "spin 1s linear infinite" }} />
                  <span>Saving...</span>
                </>
              ) : (
                <span>Save to Environment</span>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
