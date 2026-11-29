import React, { useState } from "react";
import { AlignLeft, Check } from "lucide-react";

interface BodyEditorProps {
  value: string;
  onChange: (val: string) => void;
  disabled?: boolean;
}

export const BodyEditor: React.FC<BodyEditorProps> = ({ value, onChange, disabled }) => {
  const [formatError, setFormatError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const handlePrettify = () => {
    if (!value.trim()) return;
    try {
      const parsed = JSON.parse(value);
      onChange(JSON.stringify(parsed, null, 2));
      setFormatError(null);
    } catch (err) {
      setFormatError(err instanceof Error ? err.message : "Invalid JSON");
    }
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <span style={{ fontSize: 12, color: "var(--text-secondary)" }}>
          JSON Body (application/json)
        </span>
        <button
          onClick={handlePrettify}
          disabled={disabled || !value.trim()}
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 6,
            fontSize: 12,
            color: "var(--text-secondary)",
            background: "var(--bg-input)",
            border: "1px solid var(--border-subtle)",
            padding: "4px 8px",
            borderRadius: 4,
          }}
          title="Format JSON payload"
        >
          <AlignLeft size={13} />
          <span>Format JSON</span>
        </button>
      </div>

      {formatError && (
        <div style={{ fontSize: 12, color: "var(--status-error)", padding: "4px 8px", background: "rgba(244, 63, 94, 0.1)", borderRadius: 4 }}>
          JSON Parse Error: {formatError}
        </div>
      )}

      <textarea
        value={value}
        onChange={(e) => {
          onChange(e.target.value);
          if (formatError) setFormatError(null);
        }}
        disabled={disabled}
        placeholder={disabled ? "GET / OPTIONS requests typically do not carry a body payload." : "{\n  \"key\": \"value\"\n}"}
        rows={8}
        style={{
          width: "100%",
          background: "var(--bg-input)",
          border: "1px solid var(--border-subtle)",
          borderRadius: 6,
          padding: "10px 12px",
          fontFamily: "var(--font-mono)",
          fontSize: 13,
          color: "var(--text-primary)",
          lineHeight: 1.5,
          resize: "vertical",
        }}
      />
    </div>
  );
};
