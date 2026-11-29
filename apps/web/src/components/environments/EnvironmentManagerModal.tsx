import React, { useState, useEffect } from "react";
import {
  Globe,
  Plus,
  Trash2,
  Copy,
  Check,
  X,
  Lock,
  Unlock,
  AlertTriangle,
  Loader2,
  Sparkles,
} from "lucide-react";
import type {
  Environment,
  EnvironmentVariable,
  CreateEnvironmentInput,
  UpdateEnvironmentInput,
} from "../../types/playground.js";
import { API_BASE_URL } from "../../config.js";

interface EnvironmentManagerModalProps {
  isOpen: boolean;
  onClose: () => void;
  environments: Environment[];
  activeEnvironmentId: string;
  onSetActiveEnvironment: (id: string) => Promise<void>;
  onCreateEnvironment: (input: CreateEnvironmentInput) => Promise<Environment>;
  onUpdateEnvironment: (id: string, input: UpdateEnvironmentInput) => Promise<void>;
  onDeleteEnvironment: (id: string) => Promise<void>;
  onDuplicateEnvironment: (id: string) => Promise<void>;
}

export const EnvironmentManagerModal: React.FC<EnvironmentManagerModalProps> = ({
  isOpen,
  onClose,
  environments,
  activeEnvironmentId,
  onSetActiveEnvironment,
  onCreateEnvironment,
  onUpdateEnvironment,
  onDeleteEnvironment,
  onDuplicateEnvironment,
}) => {
  const [selectedEnvId, setSelectedEnvId] = useState<string>(activeEnvironmentId);
  const [isCreatingNew, setIsCreatingNew] = useState<boolean>(false);
  const [draftName, setDraftName] = useState("");
  const [draftDesc, setDraftDesc] = useState("");
  const [draftVars, setDraftVars] = useState<EnvironmentVariable[]>([]);
  const [showSecrets, setShowSecrets] = useState<Record<string, boolean>>({});
  const [isSaving, setIsSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: "success" | "error"; text: string } | null>(null);

  // Sync draft state when selected environment changes or on initial open
  useEffect(() => {
    if (isCreatingNew) return; // Preserve active new environment draft

    const current = environments.find((e) => e.id === selectedEnvId) || environments[0];
    if (current) {
      if (selectedEnvId !== current.id) {
        setSelectedEnvId(current.id);
      }
      setDraftName(current.name);
      setDraftDesc(current.description || "");
      setDraftVars(
        (current.variables || []).map((v, i) => ({
          ...v,
          id: v.id || `var_${Date.now()}_${i}_${Math.random().toString(36).slice(2, 6)}`,
        }))
      );
    }
  }, [selectedEnvId, environments, isCreatingNew]);

  if (!isOpen) return null;

  const currentSelectedEnv = environments.find((e) => e.id === selectedEnvId);

  const handleSelectEnv = (id: string) => {
    setIsCreatingNew(false);
    setSelectedEnvId(id);
    const env = environments.find((e) => e.id === id);
    if (env) {
      setDraftName(env.name);
      setDraftDesc(env.description || "");
      setDraftVars(
        (env.variables || []).map((v, i) => ({
          ...v,
          id: v.id || `var_${Date.now()}_${i}_${Math.random().toString(36).slice(2, 6)}`,
        }))
      );
    }
    setFeedback(null);
  };

  const handleStartCreateNew = () => {
    setIsCreatingNew(true);
    setSelectedEnvId("__new__");
    setDraftName("");
    setDraftDesc("");
    setDraftVars([]);
    setFeedback(null);
  };

  const handleCancelCreateNew = () => {
    setIsCreatingNew(false);
    const fallback = environments.find((e) => e.id === activeEnvironmentId) || environments[0];
    if (fallback) {
      setSelectedEnvId(fallback.id);
      setDraftName(fallback.name);
      setDraftDesc(fallback.description || "");
      setDraftVars(
        (fallback.variables || []).map((v, i) => ({
          ...v,
          id: v.id || `var_${Date.now()}_${i}_${Math.random().toString(36).slice(2, 6)}`,
        }))
      );
    }
    setFeedback(null);
  };

  const handleAddVariableRow = () => {
    const newVar: EnvironmentVariable = {
      id: `tmp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      key: "",
      value: "",
      enabled: true,
      isSecret: false,
    };
    setDraftVars((prev) => [...prev, newVar]);
  };

  const handleVarChange = (id: string, field: keyof EnvironmentVariable, value: any) => {
    setDraftVars((prev) =>
      prev.map((v) => (v.id === id ? { ...v, [field]: value } : v))
    );
  };

  const handleDeleteVar = (id: string) => {
    setDraftVars((prev) => prev.filter((v) => v.id !== id));
  };

  const toggleShowSecret = (id: string) => {
    setShowSecrets((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const handleSaveCurrentEnv = async () => {
    if (!draftName.trim()) {
      setFeedback({ type: "error", text: "Environment name is required" });
      return;
    }

    setIsSaving(true);
    setFeedback(null);
    try {
      const cleanedVars = draftVars
        .filter((v) => v && typeof v.key === "string" && v.key.trim().length > 0)
        .map((v) => ({
          id: v.id && !v.id.startsWith("tmp_") ? v.id : undefined,
          key: v.key.trim(),
          value: v.value !== undefined && v.value !== null ? String(v.value) : "",
          enabled: v.enabled !== false,
          isSecret: Boolean(v.isSecret),
        }));

      if (isCreatingNew) {
        const created = await onCreateEnvironment({
          name: draftName.trim(),
          description: draftDesc.trim() || undefined,
          variables: cleanedVars as any,
        });
        setIsCreatingNew(false);
        setSelectedEnvId(created.id);
        setDraftName(created.name);
        setDraftDesc(created.description || "");
        setDraftVars(
          (created.variables || []).map((v, i) => ({
            ...v,
            id: v.id || `var_${Date.now()}_${i}_${Math.random().toString(36).slice(2, 6)}`,
          }))
        );
        setFeedback({ type: "success", text: `Environment "${created.name}" created successfully` });
      } else {
        await onUpdateEnvironment(selectedEnvId, {
          name: draftName.trim(),
          description: draftDesc.trim() || undefined,
          variables: cleanedVars as any,
        });
        setFeedback({ type: "success", text: `Environment "${draftName.trim()}" saved successfully` });
      }
      setTimeout(() => setFeedback(null), 3500);
    } catch (err) {
      setFeedback({ type: "error", text: err instanceof Error ? err.message : String(err) });
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteCurrent = async () => {
    if (!currentSelectedEnv || isCreatingNew) return;
    if (environments.length <= 1) {
      setFeedback({ type: "error", text: "Cannot delete the only remaining environment" });
      return;
    }
    if (window.confirm(`Delete environment "${currentSelectedEnv.name}"?`)) {
      setIsSaving(true);
      setFeedback(null);
      try {
        await onDeleteEnvironment(selectedEnvId);
        const remaining = environments.filter((e) => e.id !== selectedEnvId);
        const nextId = remaining[0]?.id || "";
        setSelectedEnvId(nextId);
        setFeedback({ type: "success", text: "Environment deleted" });
      } catch (err) {
        setFeedback({ type: "error", text: err instanceof Error ? err.message : String(err) });
      } finally {
        setIsSaving(false);
      }
    }
  };

  const handleDuplicateCurrent = async () => {
    if (!currentSelectedEnv || isCreatingNew) return;
    setIsSaving(true);
    setFeedback(null);
    try {
      await onDuplicateEnvironment(selectedEnvId);
      setFeedback({ type: "success", text: "Environment duplicated successfully" });
    } catch (err) {
      setFeedback({ type: "error", text: err instanceof Error ? err.message : String(err) });
    } finally {
      setIsSaving(false);
    }
  };

  const handleMakeActive = async () => {
    if (isCreatingNew) return;
    setIsSaving(true);
    setFeedback(null);
    try {
      await onSetActiveEnvironment(selectedEnvId);
      setFeedback({ type: "success", text: `Active environment switched to ${draftName}` });
      setTimeout(() => setFeedback(null), 3000);
    } catch (err) {
      setFeedback({ type: "error", text: err instanceof Error ? err.message : String(err) });
    } finally {
      setIsSaving(false);
    }
  };

  const isEditorVisible = isCreatingNew || Boolean(currentSelectedEnv);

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
          maxWidth: 820,
          height: 580,
          backgroundColor: "var(--bg-surface)",
          border: "1px solid var(--border-subtle)",
          borderRadius: 12,
          boxShadow: "0 20px 40px rgba(0, 0, 0, 0.5)",
          display: "flex",
          flexDirection: "column",
          overflow: "hidden",
        }}
      >
        {/* Top Header */}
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
                backgroundColor: "rgba(16, 185, 129, 0.12)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                color: "var(--accent-teal)",
              }}
            >
              <Globe size={18} />
            </div>
            <div>
              <h2 style={{ fontSize: 15, fontWeight: 700, color: "var(--text-primary)", margin: 0 }}>
                Environments &amp; Variables Manager
              </h2>
              <p style={{ fontSize: 11, color: "var(--text-muted)", margin: 0 }}>
                Define variable scopes and interpolate &#123;&#123;variable&#125;&#125; tokens in requests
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
            <X size={18} />
          </button>
        </div>

        {/* Feedback Alert */}
        {feedback && (
          <div
            style={{
              padding: "8px 20px",
              fontSize: 12,
              display: "flex",
              alignItems: "center",
              gap: 8,
              borderBottom: "1px solid var(--border-subtle)",
              backgroundColor:
                feedback.type === "success"
                  ? "rgba(16, 185, 129, 0.12)"
                  : "rgba(244, 63, 94, 0.12)",
              color: feedback.type === "success" ? "var(--status-success)" : "var(--status-error)",
            }}
          >
            {feedback.type === "success" ? <Check size={14} /> : <AlertTriangle size={14} />}
            <span>{feedback.text}</span>
          </div>
        )}

        {/* Two-Pane Body */}
        <div style={{ flex: 1, display: "flex", overflow: "hidden" }}>
          {/* Left list of environments */}
          <div
            style={{
              width: 220,
              minWidth: 220,
              borderRight: "1px solid var(--border-subtle)",
              backgroundColor: "var(--bg-panel)",
              padding: "14px 12px",
              display: "flex",
              flexDirection: "column",
              justifyContent: "space-between",
            }}
          >
            <div style={{ display: "flex", flexDirection: "column", gap: 4, overflowY: "auto" }}>
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  paddingBottom: 8,
                  borderBottom: "1px solid var(--border-subtle)",
                }}
              >
                <span
                  style={{
                    fontSize: 10,
                    fontWeight: 700,
                    color: "var(--text-muted)",
                    textTransform: "uppercase",
                    letterSpacing: "0.03em",
                  }}
                >
                  Environments
                </span>
                <span style={{ fontSize: 10, fontFamily: "var(--font-mono)", color: "var(--text-muted)" }}>
                  {environments.length} total
                </span>
              </div>

              {/* In-progress new environment draft entry */}
              {isCreatingNew && (
                <div
                  style={{
                    width: "100%",
                    textAlign: "left",
                    padding: "8px 10px",
                    borderRadius: 6,
                    fontSize: 12,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 8,
                    backgroundColor: "var(--bg-active)",
                    color: "var(--text-primary)",
                    border: "1px dashed var(--accent-teal)",
                  }}
                >
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ fontWeight: 600, display: "flex", alignItems: "center", gap: 6 }}>
                      <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                        {draftName.trim() || "New Environment"}
                      </span>
                      <span
                        style={{
                          fontSize: 9,
                          padding: "1px 5px",
                          borderRadius: 4,
                          backgroundColor: "rgba(16, 185, 129, 0.2)",
                          color: "var(--accent-teal)",
                          fontWeight: 700,
                          textTransform: "uppercase",
                        }}
                      >
                        Draft
                      </span>
                    </div>
                    <span style={{ fontSize: 10, color: "var(--text-muted)", fontFamily: "var(--font-mono)" }}>
                      {draftVars.length} vars
                    </span>
                  </div>
                </div>
              )}

              {/* Existing environments list */}
              {environments.map((env) => {
                const isActive = env.id === activeEnvironmentId;
                const isSelected = !isCreatingNew && env.id === selectedEnvId;

                return (
                  <button
                    key={env.id}
                    onClick={() => handleSelectEnv(env.id)}
                    style={{
                      width: "100%",
                      textAlign: "left",
                      padding: "8px 10px",
                      borderRadius: 6,
                      fontSize: 12,
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: 8,
                      backgroundColor: isSelected ? "var(--bg-active)" : "transparent",
                      color: isSelected ? "var(--text-primary)" : "var(--text-secondary)",
                      border: isSelected ? "1px solid var(--border-medium)" : "1px solid transparent",
                      cursor: "pointer",
                      transition: "all 0.1s ease",
                    }}
                  >
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div style={{ fontWeight: 600, display: "flex", alignItems: "center", gap: 6 }}>
                        <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                          {env.name}
                        </span>
                        {isActive && (
                          <span
                            style={{
                              width: 6,
                              height: 6,
                              borderRadius: "50%",
                              backgroundColor: "var(--accent-teal)",
                              boxShadow: "0 0 6px var(--accent-teal)",
                              flexShrink: 0,
                            }}
                            title="Active Environment"
                          />
                        )}
                      </div>
                      <span style={{ fontSize: 10, color: "var(--text-muted)", fontFamily: "var(--font-mono)" }}>
                        {(env.variables || []).length} vars
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>

            <button
              onClick={handleStartCreateNew}
              disabled={isSaving}
              style={{
                marginTop: 12,
                width: "100%",
                padding: "8px 10px",
                backgroundColor: isCreatingNew ? "var(--bg-active)" : "var(--bg-input)",
                border: "1px solid var(--border-subtle)",
                borderRadius: 6,
                color: "var(--accent-teal)",
                fontSize: 12,
                fontWeight: 600,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                gap: 6,
                cursor: "pointer",
              }}
            >
              <Plus size={14} />
              <span>New Environment</span>
            </button>
          </div>

          {/* Right Editor Pane */}
          <div style={{ flex: 1, display: "flex", flexDirection: "column", padding: 20, overflowY: "auto", gap: 16 }}>
            {isEditorVisible ? (
              <>
                {/* Environment Header Info */}
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    flexWrap: "wrap",
                    gap: 12,
                    paddingBottom: 14,
                    borderBottom: "1px solid var(--border-subtle)",
                  }}
                >
                  <div style={{ display: "flex", flexDirection: "column", gap: 6, flex: 1, minWidth: 240 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                      <input
                        type="text"
                        value={draftName}
                        onChange={(e) => setDraftName(e.target.value)}
                        placeholder="Environment Name (e.g. Staging)"
                        style={{
                          fontSize: 14,
                          fontWeight: 700,
                          color: "var(--text-primary)",
                          backgroundColor: "var(--bg-input)",
                          padding: "6px 12px",
                          borderRadius: 6,
                          border: "1px solid var(--border-subtle)",
                          outline: "none",
                          width: 260,
                        }}
                      />

                      {isCreatingNew ? (
                        <span
                          style={{
                            fontSize: 11,
                            fontWeight: 600,
                            color: "var(--accent-teal)",
                            backgroundColor: "rgba(16, 185, 129, 0.12)",
                            border: "1px dashed var(--accent-teal)",
                            padding: "3px 8px",
                            borderRadius: 6,
                          }}
                        >
                          New Draft
                        </span>
                      ) : currentSelectedEnv && currentSelectedEnv.id === activeEnvironmentId ? (
                        <span
                          style={{
                            fontSize: 11,
                            fontWeight: 600,
                            color: "var(--accent-teal)",
                            backgroundColor: "var(--accent-teal-soft)",
                            border: "1px solid rgba(16, 185, 129, 0.25)",
                            padding: "3px 8px",
                            borderRadius: 6,
                          }}
                        >
                          Active
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={handleMakeActive}
                          disabled={isSaving}
                          style={{
                            fontSize: 11,
                            fontWeight: 500,
                            padding: "4px 10px",
                            borderRadius: 6,
                            backgroundColor: "var(--bg-input)",
                            color: "var(--text-secondary)",
                            border: "1px solid var(--border-subtle)",
                            cursor: "pointer",
                          }}
                        >
                          Set as Active
                        </button>
                      )}
                    </div>

                    <input
                      type="text"
                      value={draftDesc}
                      onChange={(e) => setDraftDesc(e.target.value)}
                      placeholder="Add an optional description..."
                      style={{
                        fontSize: 12,
                        color: "var(--text-muted)",
                        background: "transparent",
                        border: "none",
                        outline: "none",
                        width: "100%",
                      }}
                    />
                  </div>

                  {/* Actions */}
                  <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                    {isCreatingNew ? (
                      <button
                        type="button"
                        onClick={handleCancelCreateNew}
                        style={{
                          fontSize: 11,
                          padding: "4px 10px",
                          borderRadius: 6,
                          backgroundColor: "transparent",
                          color: "var(--text-muted)",
                          border: "1px solid var(--border-subtle)",
                          cursor: "pointer",
                        }}
                      >
                        Discard Draft
                      </button>
                    ) : (
                      <>
                        <button
                          onClick={handleDuplicateCurrent}
                          disabled={isSaving}
                          style={{
                            padding: 6,
                            color: "var(--text-muted)",
                            background: "transparent",
                            border: "none",
                            borderRadius: 4,
                            display: "flex",
                            alignItems: "center",
                            cursor: "pointer",
                          }}
                          title="Duplicate Environment"
                        >
                          <Copy size={15} />
                        </button>
                        {environments.length > 1 && (
                          <button
                            onClick={handleDeleteCurrent}
                            disabled={isSaving}
                            style={{
                              padding: 6,
                              color: "var(--text-muted)",
                              background: "transparent",
                              border: "none",
                              borderRadius: 4,
                              display: "flex",
                              alignItems: "center",
                              cursor: "pointer",
                            }}
                            title="Delete Environment"
                          >
                            <Trash2 size={15} />
                          </button>
                        )}
                      </>
                    )}
                  </div>
                </div>

                {/* Variables Table */}
                <div style={{ flex: 1, display: "flex", flexDirection: "column", minHeight: 0 }}>
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      marginBottom: 8,
                    }}
                  >
                    <span style={{ fontSize: 12, fontWeight: 700, color: "var(--text-secondary)" }}>
                      Variables
                    </span>
                    <button
                      type="button"
                      onClick={handleAddVariableRow}
                      style={{
                        fontSize: 11,
                        fontWeight: 600,
                        color: "var(--accent-teal)",
                        background: "transparent",
                        border: "none",
                        display: "flex",
                        alignItems: "center",
                        gap: 4,
                        cursor: "pointer",
                      }}
                    >
                      <Plus size={13} />
                      <span>Add Variable</span>
                    </button>
                  </div>

                  <div
                    style={{
                      border: "1px solid var(--border-subtle)",
                      borderRadius: 8,
                      overflow: "hidden",
                      backgroundColor: "var(--bg-panel)",
                    }}
                  >
                    <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
                      <thead>
                        <tr
                          style={{
                            backgroundColor: "var(--bg-input)",
                            borderBottom: "1px solid var(--border-subtle)",
                            color: "var(--text-muted)",
                            fontSize: 10,
                            textTransform: "uppercase",
                          }}
                        >
                          <th style={{ padding: "8px 10px", width: 40, textAlign: "center" }}>Use</th>
                          <th style={{ padding: "8px 10px", width: 160, textAlign: "left" }}>Variable Key</th>
                          <th style={{ padding: "8px 10px", textAlign: "left" }}>Value</th>
                          <th style={{ padding: "8px 10px", width: 50, textAlign: "center" }}>Secret</th>
                          <th style={{ padding: "8px 10px", width: 40, textAlign: "center" }}>Del</th>
                        </tr>
                      </thead>
                      <tbody>
                        {draftVars.length === 0 ? (
                          <tr>
                            <td
                              colSpan={5}
                              style={{
                                padding: "28px 10px",
                                textAlign: "center",
                                color: "var(--text-dim)",
                                fontSize: 11,
                              }}
                            >
                              No variables configured. Click "+ Add Variable" to add a variable (e.g. baseUrl).
                            </td>
                          </tr>
                        ) : (
                          draftVars.map((v) => {
                            const isRevealed = Boolean(showSecrets[v.id]);

                            return (
                              <tr key={v.id} style={{ borderBottom: "1px solid var(--border-subtle)" }}>
                                <td style={{ padding: "6px 10px", textAlign: "center" }}>
                                  <input
                                    type="checkbox"
                                    checked={v.enabled}
                                    onChange={(e) => handleVarChange(v.id, "enabled", e.target.checked)}
                                    style={{ cursor: "pointer" }}
                                    title={v.enabled ? "Variable enabled" : "Variable disabled"}
                                  />
                                </td>
                                <td style={{ padding: "6px 10px" }}>
                                  <input
                                    type="text"
                                    value={v.key}
                                    onChange={(e) => handleVarChange(v.id, "key", e.target.value)}
                                    placeholder="e.g. baseUrl"
                                    style={{
                                      width: "100%",
                                      padding: "4px 8px",
                                      backgroundColor: "var(--bg-input)",
                                      border: "1px solid var(--border-subtle)",
                                      borderRadius: 4,
                                      color: "var(--text-primary)",
                                      fontFamily: "var(--font-mono)",
                                      fontSize: 11,
                                      outline: "none",
                                    }}
                                  />
                                </td>
                                <td style={{ padding: "6px 10px" }}>
                                  <div style={{ position: "relative", display: "flex", alignItems: "center" }}>
                                    <input
                                      type={v.isSecret && !isRevealed ? "password" : "text"}
                                      value={v.value}
                                      onChange={(e) => handleVarChange(v.id, "value", e.target.value)}
                                      placeholder={`Value (e.g. ${API_BASE_URL})`}
                                      style={{
                                        width: "100%",
                                        padding: "4px 28px 4px 8px",
                                        backgroundColor: "var(--bg-input)",
                                        border: "1px solid var(--border-subtle)",
                                        borderRadius: 4,
                                        color: "var(--text-primary)",
                                        fontFamily: "var(--font-mono)",
                                        fontSize: 11,
                                        outline: "none",
                                      }}
                                    />
                                    {v.isSecret && (
                                      <button
                                        type="button"
                                        onClick={() => toggleShowSecret(v.id)}
                                        style={{
                                          position: "absolute",
                                          right: 6,
                                          background: "transparent",
                                          border: "none",
                                          color: "var(--text-muted)",
                                          cursor: "pointer",
                                          display: "flex",
                                          alignItems: "center",
                                        }}
                                        title={isRevealed ? "Hide secret" : "Reveal secret"}
                                      >
                                        {isRevealed ? <Unlock size={12} /> : <Lock size={12} />}
                                      </button>
                                    )}
                                  </div>
                                </td>
                                <td style={{ padding: "6px 10px", textAlign: "center" }}>
                                  <button
                                    type="button"
                                    onClick={() => handleVarChange(v.id, "isSecret", !v.isSecret)}
                                    style={{
                                      background: "transparent",
                                      border: "none",
                                      color: v.isSecret ? "var(--status-warning)" : "var(--text-dim)",
                                      cursor: "pointer",
                                      padding: 2,
                                    }}
                                    title={v.isSecret ? "Secret (Masked)" : "Plain Text (click to mark secret)"}
                                  >
                                    <Lock size={13} />
                                  </button>
                                </td>
                                <td style={{ padding: "6px 10px", textAlign: "center" }}>
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteVar(v.id)}
                                    style={{
                                      background: "transparent",
                                      border: "none",
                                      color: "var(--text-dim)",
                                      cursor: "pointer",
                                      padding: 2,
                                    }}
                                    title="Delete variable"
                                  >
                                    <Trash2 size={13} />
                                  </button>
                                </td>
                              </tr>
                            );
                          })
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Bottom Actions */}
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "flex-end",
                    gap: 10,
                    paddingTop: 10,
                    borderTop: "1px solid var(--border-subtle)",
                  }}
                >
                  <button
                    type="button"
                    onClick={onClose}
                    style={{
                      padding: "6px 14px",
                      fontSize: 12,
                      color: "var(--text-muted)",
                      background: "transparent",
                      border: "none",
                      borderRadius: 6,
                      cursor: "pointer",
                    }}
                  >
                    Close
                  </button>
                  <button
                    type="button"
                    onClick={handleSaveCurrentEnv}
                    disabled={isSaving}
                    style={{
                      padding: "6px 18px",
                      fontSize: 12,
                      fontWeight: 600,
                      color: "#ffffff",
                      backgroundColor: "var(--accent-teal)",
                      border: "none",
                      borderRadius: 6,
                      cursor: isSaving ? "not-allowed" : "pointer",
                      boxShadow: "0 2px 8px var(--accent-teal-glow)",
                      opacity: isSaving ? 0.7 : 1,
                      display: "flex",
                      alignItems: "center",
                      gap: 6,
                    }}
                  >
                    {isSaving && <Loader2 size={13} className="animate-spin" />}
                    <span>{isSaving ? "Saving..." : isCreatingNew ? "Create Environment" : "Save Changes"}</span>
                  </button>
                </div>
              </>
            ) : (
              <div
                style={{
                  flex: 1,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  color: "var(--text-muted)",
                  fontSize: 13,
                }}
              >
                Select an environment or click "+ New Environment" to create one.
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
