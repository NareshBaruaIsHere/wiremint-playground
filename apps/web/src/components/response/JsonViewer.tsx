import React, { useState } from "react";
import { Copy, Check } from "lucide-react";

interface JsonViewerProps {
  data: unknown;
  rawText?: string;
}

export const JsonViewer: React.FC<JsonViewerProps> = ({ data, rawText }) => {
  const [copied, setCopied] = useState(false);

  const formatted =
    typeof data === "object" && data !== null
      ? JSON.stringify(data, null, 2)
      : rawText || String(data ?? "");

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(formatted);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback if clipboard API is restricted in test sandbox
    }
  };

  // Simple tokenized syntax highlighter for clean dark presentation
  const renderHighlighted = (jsonString: string) => {
    const escaped = jsonString
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;");

    const highlighted = escaped.replace(
      /("(\\u[a-zA-Z0-9]{4}|\\[^u]|[^\\"])*"(\s*:)?|\b(true|false|null)\b|-?\d+(?:\.\d*)?(?:[eE][+\-]?\d+)?)/g,
      (match) => {
        let cls = "color: #e2e8f0;"; // default
        if (/^"/.test(match)) {
          if (/:$/.test(match)) {
            cls = "color: #38bdf8;"; // key (sky blue)
          } else {
            cls = "color: #34d399;"; // string (emerald)
          }
        } else if (/true|false/.test(match)) {
          cls = "color: #fbbf24;"; // boolean (amber)
        } else if (/null/.test(match)) {
          cls = "color: #f43f5e;"; // null (rose)
        } else {
          cls = "color: #a78bfa;"; // number (purple)
        }
        return `<span style="${cls}">${match}</span>`;
      }
    );

    return <pre dangerouslySetInnerHTML={{ __html: highlighted }} style={{ margin: 0, fontFamily: "var(--font-mono)", fontSize: 13, lineHeight: 1.6 }} />;
  };

  return (
    <div style={{ position: "relative" }}>
      <div style={{ position: "absolute", top: 8, right: 8, zIndex: 2 }}>
        <button
          onClick={handleCopy}
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 6,
            fontSize: 11,
            color: copied ? "var(--accent-teal)" : "var(--text-secondary)",
            background: "var(--bg-input)",
            border: "1px solid var(--border-subtle)",
            padding: "4px 8px",
            borderRadius: 4,
          }}
          title="Copy formatted JSON to clipboard"
        >
          {copied ? <Check size={12} /> : <Copy size={12} />}
          <span>{copied ? "Copied" : "Copy"}</span>
        </button>
      </div>

      <div
        style={{
          background: "var(--bg-surface)",
          border: "1px solid var(--border-subtle)",
          borderRadius: 6,
          padding: 16,
          overflowX: "auto",
          maxHeight: "520px",
        }}
      >
        {renderHighlighted(formatted)}
      </div>
    </div>
  );
};
