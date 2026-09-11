import React, { useState, KeyboardEvent } from "react";
import { Send, Loader2 } from "lucide-react";
import { useTheme } from "../../../context/ThemeContext";

interface ChatInputProps {
  onSend: (message: string) => void;
  isLoading: boolean;
}

export const ChatInput: React.FC<ChatInputProps> = ({ onSend, isLoading }) => {
  const { mode } = useTheme();
  const isDark = mode === "dark";
  const [text, setText] = useState("");

  const handleSend = () => {
    const trimmed = text.trim();
    if (!trimmed || isLoading) return;
    onSend(trimmed);
    setText("");
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        gap: 10,
        padding: "10px 14px",
        borderRadius: 12,
        background: isDark
          ? "linear-gradient(180deg, #0b1728 0%, #071120 100%)"
          : "linear-gradient(180deg, #ffffff 0%, #f8fafc 100%)",
        border: isDark
          ? "1px solid rgba(17, 193, 202, 0.25)"
          : "1px solid rgba(17, 193, 202, 0.35)",
        boxShadow: isDark
          ? "0 4px 20px rgba(0, 0, 0, 0.4)"
          : "0 4px 12px rgba(0, 0, 0, 0.06)",
      }}
    >
      <input
        type="text"
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={handleKeyDown}
        placeholder="Ask about alerts, incidents, cameras, or system activity..."
        disabled={isLoading}
        style={{
          flex: 1,
          background: "transparent",
          border: "none",
          outline: "none",
          color: isDark ? "#e2e8f0" : "#0f172a",
          fontSize: 13,
          letterSpacing: "0.3px",
        }}
      />

      <button
        onClick={handleSend}
        disabled={isLoading || !text.trim()}
        style={{
          display: "flex",
          alignItems: "center",
          gap: 6,
          padding: "8px 16px",
          borderRadius: 8,
          fontSize: 12,
          fontWeight: 700,
          letterSpacing: "0.5px",
          border: "none",
          background: text.trim() && !isLoading
            ? "linear-gradient(135deg, #11c1ca 0%, #087d85 100%)"
            : isDark
            ? "rgba(17, 193, 202, 0.15)"
            : "rgba(17, 193, 202, 0.12)",
          color: text.trim() && !isLoading ? "#060c18" : isDark ? "#475569" : "#94a3b8",
          cursor: text.trim() && !isLoading ? "pointer" : "not-allowed",
          boxShadow: text.trim() && !isLoading ? "0 0 12px rgba(17, 193, 202, 0.4)" : "none",
          transition: "all 0.2s ease",
        }}
      >
        {isLoading ? (
          <>
            <Loader2 size={15} style={{ animation: "spin 1s linear infinite" }} />
            <span>Analyzing...</span>
          </>
        ) : (
          <>
            <span>Send</span>
            <Send size={14} />
          </>
        )}
      </button>

      <style>{`
        @keyframes spin {
          from { transform: rotate(0deg); }
          to { transform: rotate(360deg); }
        }
      `}</style>
    </div>
  );
};
