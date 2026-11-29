import React from "react";
import { Plus, Trash2 } from "lucide-react";
import type { KeyValuePair } from "../../types/playground.js";

interface KeyValueEditorProps {
  pairs: KeyValuePair[];
  onChange: (pairs: KeyValuePair[]) => void;
  keyPlaceholder?: string;
  valuePlaceholder?: string;
}

export const KeyValueEditor: React.FC<KeyValueEditorProps> = ({
  pairs,
  onChange,
  keyPlaceholder = "Key",
  valuePlaceholder = "Value",
}) => {
  const handleToggle = (id: string) => {
    onChange(
      pairs.map((p) => (p.id === id ? { ...p, enabled: !p.enabled } : p))
    );
  };

  const handleKeyChange = (id: string, key: string) => {
    onChange(pairs.map((p) => (p.id === id ? { ...p, key } : p)));
  };

  const handleValueChange = (id: string, value: string) => {
    onChange(pairs.map((p) => (p.id === id ? { ...p, value } : p)));
  };

  const handleDelete = (id: string) => {
    onChange(pairs.filter((p) => p.id !== id));
  };

  const handleAdd = () => {
    onChange([
      ...pairs,
      {
        id: `kv_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
        key: "",
        value: "",
        enabled: true,
      },
    ]);
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
      {pairs.length === 0 ? (
        <div style={{ padding: "16px 0", color: "var(--text-muted)", fontSize: 13, textAlign: "center" }}>
          No entries defined yet. Click "Add Entry" below.
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          {pairs.map((item) => (
            <div
              key={item.id}
              style={{
                display: "grid",
                gridTemplateColumns: "24px 1fr 1fr 28px",
                gap: 8,
                alignItems: "center",
              }}
            >
              <input
                type="checkbox"
                checked={item.enabled}
                onChange={() => handleToggle(item.id)}
                style={{ cursor: "pointer", accentColor: "var(--accent-teal)" }}
                title="Enable / Disable"
              />

              <input
                type="text"
                value={item.key}
                onChange={(e) => handleKeyChange(item.id, e.target.value)}
                placeholder={keyPlaceholder}
                style={{
                  background: "var(--bg-input)",
                  border: "1px solid var(--border-subtle)",
                  borderRadius: 4,
                  padding: "6px 10px",
                  fontSize: 12,
                  fontFamily: "var(--font-mono)",
                  color: item.enabled ? "var(--text-primary)" : "var(--text-muted)",
                }}
              />

              <input
                type="text"
                value={item.value}
                onChange={(e) => handleValueChange(item.id, e.target.value)}
                placeholder={valuePlaceholder}
                style={{
                  background: "var(--bg-input)",
                  border: "1px solid var(--border-subtle)",
                  borderRadius: 4,
                  padding: "6px 10px",
                  fontSize: 12,
                  fontFamily: "var(--font-mono)",
                  color: item.enabled ? "var(--text-primary)" : "var(--text-muted)",
                }}
              />

              <button
                onClick={() => handleDelete(item.id)}
                style={{
                  color: "var(--text-muted)",
                  padding: 4,
                  borderRadius: 4,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
                title="Delete Row"
              >
                <Trash2 size={14} />
              </button>
            </div>
          ))}
        </div>
      )}

      <div style={{ marginTop: 8 }}>
        <button
          onClick={handleAdd}
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 6,
            fontSize: 12,
            color: "var(--accent-teal)",
            background: "var(--accent-teal-soft)",
            padding: "5px 10px",
            borderRadius: 4,
            fontWeight: 500,
          }}
        >
          <Plus size={13} />
          <span>Add Entry</span>
        </button>
      </div>
    </div>
  );
};
