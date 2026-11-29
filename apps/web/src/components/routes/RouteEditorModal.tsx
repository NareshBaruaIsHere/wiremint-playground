import React, { useState, useEffect } from "react";
import {
  X,
  Plus,
  Sparkles,
  AlertTriangle,
  Code2,
  Clock,
  Sliders,
  CheckCircle2,
  FileJson,
} from "lucide-react";
import type {
  HttpMethod,
  CustomRoute,
  CreateCustomRouteInput,
  UpdateCustomRouteInput,
} from "../../types/playground.js";

interface RouteEditorModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (routeData: CreateCustomRouteInput | UpdateCustomRouteInput) => Promise<void>;
  initialRoute?: CustomRoute | null;
  isSaving: boolean;
}

const COMMON_STATUS_CODES = [200, 201, 204, 400, 401, 403, 404, 500];
const COMMON_DELAYS = [0, 250, 500, 1000, 2000];

export const RouteEditorModal: React.FC<RouteEditorModalProps> = ({
  isOpen,
  onClose,
  onSave,
  initialRoute,
  isSaving,
}) => {
  const [name, setName] = useState("");
  const [method, setMethod] = useState<HttpMethod>("GET");
  const [path, setPath] = useState("/api/products");
  const [statusCode, setStatusCode] = useState<number>(200);
  const [delayMs, setDelayMs] = useState<number>(0);
  const [headersJson, setHeadersJson] = useState('{\n  "Content-Type": "application/json"\n}');
  const [bodyText, setBodyText] = useState(
    JSON.stringify(
      {
        success: true,
        data: [
          { id: 1, name: "Keyboard", price: 1200 },
          { id: 2, name: "Mouse", price: 650 },
        ],
      },
      null,
      2
    )
  );
  const [enabled, setEnabled] = useState(true);
  const [jsonError, setJsonError] = useState<string | null>(null);
  const [generalError, setGeneralError] = useState<string | null>(null);

  useEffect(() => {
    if (initialRoute) {
      setName(initialRoute.name);
      setMethod(initialRoute.method);
      const displayPath = initialRoute.path.startsWith("/api")
        ? initialRoute.path
        : `/api${initialRoute.path}`;
      setPath(displayPath);
      setStatusCode(initialRoute.statusCode);
      setDelayMs(initialRoute.delayMs || 0);
      setHeadersJson(JSON.stringify(initialRoute.headers || {}, null, 2));
      setBodyText(
        typeof initialRoute.body === "object"
          ? JSON.stringify(initialRoute.body, null, 2)
          : String(initialRoute.body || "")
      );
      setEnabled(initialRoute.enabled);
    } else {
      setName("");
      setMethod("GET");
      setPath("/api/products");
      setStatusCode(200);
      setDelayMs(0);
      setHeadersJson('{\n  "Content-Type": "application/json"\n}');
      setBodyText(
        JSON.stringify(
          {
            success: true,
            data: [
              { id: 1, name: "Keyboard", price: 1200 },
              { id: 2, name: "Mouse", price: 650 },
            ],
          },
          null,
          2
        )
      );
      setEnabled(true);
    }
    setJsonError(null);
    setGeneralError(null);
  }, [initialRoute, isOpen]);

  if (!isOpen) return null;

  const handleFormatJson = () => {
    try {
      const parsed = JSON.parse(bodyText);
      setBodyText(JSON.stringify(parsed, null, 2));
      setJsonError(null);
    } catch (err) {
      setJsonError(`Invalid JSON: ${err instanceof Error ? err.message : String(err)}`);
    }
  };

  const handleInsertToken = (token: string) => {
    setBodyText((prev) => {
      return prev + `\n// Template placeholder:\n"${token}"`;
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setGeneralError(null);

    if (!name.trim()) {
      setGeneralError("Route name is required.");
      return;
    }

    if (!path.trim()) {
      setGeneralError("Route URL path is required.");
      return;
    }

    let parsedHeaders: Record<string, string> = {};
    if (headersJson.trim()) {
      try {
        parsedHeaders = JSON.parse(headersJson);
      } catch {
        setGeneralError("Headers must be valid JSON.");
        return;
      }
    }

    let parsedBody: unknown = null;
    if (bodyText.trim()) {
      try {
        parsedBody = JSON.parse(bodyText);
      } catch (err) {
        setJsonError(`JSON Syntax Error: ${err instanceof Error ? err.message : String(err)}`);
        return;
      }
    }

    try {
      await onSave({
        name: name.trim(),
        method,
        path: path.trim(),
        statusCode,
        delayMs,
        headers: parsedHeaders,
        body: parsedBody,
        enabled,
      });
      onClose();
    } catch (err) {
      setGeneralError(err instanceof Error ? err.message : String(err));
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
        background: "rgba(0, 0, 0, 0.75)",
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
          background: "var(--bg-card)",
          border: "1px solid var(--border-subtle)",
          borderRadius: 10,
          width: "100%",
          maxWidth: 680,
          maxHeight: "90vh",
          display: "flex",
          flexDirection: "column",
          boxShadow: "0 20px 40px rgba(0, 0, 0, 0.5)",
          overflow: "hidden",
        }}
      >
        {/* Header */}
        <div
          style={{
            padding: "16px 22px",
            borderBottom: "1px solid var(--border-subtle)",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <div
              style={{
                width: 28,
                height: 28,
                borderRadius: 6,
                background: "rgba(16, 185, 129, 0.15)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                border: "1px solid rgba(16, 185, 129, 0.3)",
              }}
            >
              <Plus size={16} color="var(--accent-teal)" />
            </div>
            <div>
              <h3 style={{ fontSize: 15, fontWeight: 700, color: "var(--text-primary)", margin: 0 }}>
                {initialRoute ? "Edit Mock Route" : "Create New Mock Route"}
              </h3>
              <p style={{ fontSize: 11, color: "var(--text-muted)", margin: 0 }}>
                Define a dynamic endpoint with custom status, headers, and parameterized responses.
              </p>
            </div>
          </div>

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
            <X size={18} />
          </button>
        </div>

        {/* Scrollable Form Body */}
        <form onSubmit={handleSubmit} style={{ overflowY: "auto", padding: "20px 22px", display: "flex", flexDirection: "column", gap: 18 }}>
          {generalError && (
            <div
              style={{
                background: "rgba(244, 63, 94, 0.12)",
                border: "1px solid rgba(244, 63, 94, 0.3)",
                color: "#f43f5e",
                padding: "10px 14px",
                borderRadius: 6,
                fontSize: 12,
                display: "flex",
                alignItems: "center",
                gap: 8,
              }}
            >
              <AlertTriangle size={15} />
              <span>{generalError}</span>
            </div>
          )}

          {/* Route Name */}
          <div>
            <label style={{ display: "block", fontSize: 12, fontWeight: 600, color: "var(--text-primary)", marginBottom: 6 }}>
              Route Name *
            </label>
            <input
              type="text"
              placeholder="e.g. Get Products Catalog"
              value={name}
              onChange={(e) => setName(e.target.value)}
              style={{
                width: "100%",
                padding: "8px 12px",
                borderRadius: 6,
                background: "var(--bg-surface)",
                border: "1px solid var(--border-subtle)",
                color: "var(--text-primary)",
                fontSize: 12,
                outline: "none",
              }}
            />
          </div>

          {/* Method and Path Row */}
          <div style={{ display: "grid", gridTemplateColumns: "130px 1fr", gap: 12 }}>
            <div>
              <label style={{ display: "block", fontSize: 12, fontWeight: 600, color: "var(--text-primary)", marginBottom: 6 }}>
                HTTP Method
              </label>
              <select
                value={method}
                onChange={(e) => setMethod(e.target.value as HttpMethod)}
                style={{
                  width: "100%",
                  padding: "8px 10px",
                  borderRadius: 6,
                  background: "var(--bg-surface)",
                  border: "1px solid var(--border-subtle)",
                  color: "var(--text-primary)",
                  fontSize: 12,
                  fontWeight: 600,
                  outline: "none",
                }}
              >
                <option value="GET">GET</option>
                <option value="POST">POST</option>
                <option value="PUT">PUT</option>
                <option value="PATCH">PATCH</option>
                <option value="DELETE">DELETE</option>
              </select>
            </div>

            <div>
              <label style={{ display: "block", fontSize: 12, fontWeight: 600, color: "var(--text-primary)", marginBottom: 6 }}>
                URL Path *
              </label>
              <input
                type="text"
                placeholder="e.g. /api/products or /api/products/:id"
                value={path}
                onChange={(e) => setPath(e.target.value)}
                style={{
                  width: "100%",
                  padding: "8px 12px",
                  borderRadius: 6,
                  background: "var(--bg-surface)",
                  border: "1px solid var(--border-subtle)",
                  color: "var(--text-primary)",
                  fontFamily: "var(--font-mono)",
                  fontSize: 12,
                  outline: "none",
                }}
              />
              <span style={{ fontSize: 10, color: "var(--text-muted)", marginTop: 4, display: "block" }}>
                Use <code>:param</code> for variables (e.g. <code>/api/users/:id</code>). Query params supported automatically.
              </span>
            </div>
          </div>

          {/* Status Code & Delay */}
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16 }}>
            {/* Status Code */}
            <div>
              <label style={{ display: "block", fontSize: 12, fontWeight: 600, color: "var(--text-primary)", marginBottom: 6 }}>
                Status Code ({statusCode})
              </label>
              <div style={{ display: "flex", gap: 4, flexWrap: "wrap", marginBottom: 6 }}>
                {COMMON_STATUS_CODES.map((code) => (
                  <button
                    key={code}
                    type="button"
                    onClick={() => setStatusCode(code)}
                    style={{
                      padding: "3px 7px",
                      borderRadius: 4,
                      fontSize: 10,
                      fontWeight: 600,
                      background: statusCode === code ? "var(--bg-active)" : "var(--bg-surface)",
                      color: statusCode === code ? "var(--accent-teal)" : "var(--text-secondary)",
                      border: "1px solid var(--border-subtle)",
                      cursor: "pointer",
                    }}
                  >
                    {code}
                  </button>
                ))}
              </div>
              <input
                type="number"
                min="100"
                max="599"
                value={statusCode}
                onChange={(e) => setStatusCode(Number(e.target.value))}
                style={{
                  width: "100%",
                  padding: "6px 10px",
                  borderRadius: 6,
                  background: "var(--bg-surface)",
                  border: "1px solid var(--border-subtle)",
                  color: "var(--text-primary)",
                  fontSize: 12,
                  outline: "none",
                }}
              />
            </div>

            {/* Delay */}
            <div>
              <label style={{ display: "block", fontSize: 12, fontWeight: 600, color: "var(--text-primary)", marginBottom: 6 }}>
                Response Delay ({delayMs} ms)
              </label>
              <div style={{ display: "flex", gap: 4, flexWrap: "wrap", marginBottom: 6 }}>
                {COMMON_DELAYS.map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => setDelayMs(d)}
                    style={{
                      padding: "3px 7px",
                      borderRadius: 4,
                      fontSize: 10,
                      fontWeight: 500,
                      background: delayMs === d ? "var(--bg-active)" : "var(--bg-surface)",
                      color: delayMs === d ? "var(--accent-teal)" : "var(--text-secondary)",
                      border: "1px solid var(--border-subtle)",
                      cursor: "pointer",
                    }}
                  >
                    {d === 0 ? "None" : `${d}ms`}
                  </button>
                ))}
              </div>
              <input
                type="number"
                min="0"
                max="10000"
                step="50"
                value={delayMs}
                onChange={(e) => setDelayMs(Number(e.target.value))}
                style={{
                  width: "100%",
                  padding: "6px 10px",
                  borderRadius: 6,
                  background: "var(--bg-surface)",
                  border: "1px solid var(--border-subtle)",
                  color: "var(--text-primary)",
                  fontSize: 12,
                  outline: "none",
                }}
              />
            </div>
          </div>

          {/* Response Body (JSON) */}
          <div>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 6 }}>
              <label style={{ fontSize: 12, fontWeight: 600, color: "var(--text-primary)" }}>
                Response Body (JSON)
              </label>
              <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <button
                  type="button"
                  onClick={handleFormatJson}
                  style={{
                    background: "var(--bg-surface)",
                    border: "1px solid var(--border-subtle)",
                    color: "var(--text-secondary)",
                    fontSize: 10,
                    padding: "3px 7px",
                    borderRadius: 4,
                    cursor: "pointer",
                  }}
                >
                  Beautify JSON
                </button>
              </div>
            </div>

            <textarea
              rows={8}
              value={bodyText}
              onChange={(e) => {
                setBodyText(e.target.value);
                setJsonError(null);
              }}
              style={{
                width: "100%",
                padding: "10px 12px",
                borderRadius: 6,
                background: "var(--bg-surface)",
                border: `1px solid ${jsonError ? "#f43f5e" : "var(--border-subtle)"}`,
                color: "var(--text-primary)",
                fontFamily: "var(--font-mono)",
                fontSize: 11,
                lineHeight: 1.5,
                outline: "none",
                resize: "vertical",
              }}
            />

            {jsonError && (
              <span style={{ fontSize: 11, color: "#f43f5e", marginTop: 4, display: "block" }}>
                {jsonError}
              </span>
            )}

            {/* Template Interpolation Helpers */}
            <div style={{ marginTop: 8 }}>
              <span style={{ fontSize: 10, color: "var(--text-muted)", display: "block", marginBottom: 4 }}>
                Safe Template Interpolation Variables (click to insert):
              </span>
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                {["{{params.id}}", "{{query.category}}", "{{query.page}}", "{{requestId}}"].map((token) => (
                  <button
                    key={token}
                    type="button"
                    onClick={() => handleInsertToken(token)}
                    style={{
                      background: "var(--bg-surface)",
                      border: "1px solid var(--border-subtle)",
                      color: "var(--accent-teal)",
                      fontSize: 10,
                      fontFamily: "var(--font-mono)",
                      padding: "2px 6px",
                      borderRadius: 4,
                      cursor: "pointer",
                    }}
                    title={`Insert ${token}`}
                  >
                    + {token}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Enabled Toggle */}
          <div style={{ display: "flex", alignItems: "center", gap: 8, paddingTop: 6 }}>
            <input
              type="checkbox"
              id="route_enabled"
              checked={enabled}
              onChange={(e) => setEnabled(e.target.checked)}
              style={{ accentColor: "var(--accent-teal)", width: 15, height: 15, cursor: "pointer" }}
            />
            <label htmlFor="route_enabled" style={{ fontSize: 12, color: "var(--text-primary)", cursor: "pointer" }}>
              Enable this route immediately upon saving
            </label>
          </div>

          {/* Footer Action Buttons */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "flex-end",
              gap: 10,
              paddingTop: 12,
              borderTop: "1px solid var(--border-subtle)",
            }}
          >
            <button
              type="button"
              onClick={onClose}
              disabled={isSaving}
              style={{
                padding: "8px 16px",
                borderRadius: 6,
                background: "transparent",
                border: "1px solid var(--border-subtle)",
                color: "var(--text-secondary)",
                fontSize: 12,
                cursor: "pointer",
              }}
            >
              Cancel
            </button>

            <button
              type="submit"
              disabled={isSaving}
              style={{
                padding: "8px 18px",
                borderRadius: 6,
                background: "var(--accent-teal)",
                border: "none",
                color: "#ffffff",
                fontSize: 12,
                fontWeight: 600,
                cursor: isSaving ? "not-allowed" : "pointer",
                display: "flex",
                alignItems: "center",
                gap: 6,
              }}
            >
              <CheckCircle2 size={14} />
              <span>{isSaving ? "Saving..." : initialRoute ? "Save Changes" : "Create Route"}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
