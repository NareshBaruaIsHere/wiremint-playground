import React from "react";
import { Terminal, Send, ArrowUpRight } from "lucide-react";

export const EmptyState: React.FC = () => {
  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        padding: "60px 24px",
        textAlign: "center",
        color: "var(--text-muted)",
        gap: 16,
      }}
    >
      <div
        style={{
          width: 52,
          height: 52,
          borderRadius: 12,
          background: "var(--bg-input)",
          border: "1px solid var(--border-subtle)",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <Terminal size={26} color="var(--accent-teal)" />
      </div>

      <div style={{ maxWidth: 380 }}>
        <h3 style={{ fontSize: 15, fontWeight: 600, color: "var(--text-primary)", marginBottom: 6 }}>
          Ready to dispatch request
        </h3>
        <p style={{ fontSize: 13, color: "var(--text-secondary)", lineHeight: 1.5 }}>
          Select one of the verified M01 mock endpoints from the sidebar or enter a URL above and click <strong>Send</strong>.
        </p>
      </div>

      <div
        style={{
          display: "inline-flex",
          alignItems: "center",
          gap: 6,
          fontSize: 11,
          fontFamily: "var(--font-mono)",
          color: "var(--text-muted)",
          background: "var(--bg-input)",
          padding: "4px 10px",
          borderRadius: 4,
          border: "1px solid var(--border-subtle)",
        }}
      >
        <span>Shortcut: Ctrl + Enter</span>
      </div>
    </div>
  );
};
