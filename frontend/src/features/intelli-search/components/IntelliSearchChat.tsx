import React, { useState, useRef, useEffect } from "react";
import { Trash2, Bot, History, X, ChevronLeft } from "lucide-react";
import { ChatMessage, Message } from "./ChatMessage";
import { ChatInput } from "./ChatInput";
import { SuggestedQuestions } from "./SuggestedQuestions";
import { useTheme } from "../../../context/ThemeContext";
import { intelliSearchManager, ChatSession } from "../services/intelliSearchManager";

export const IntelliSearchChat: React.FC = () => {
  const { mode } = useTheme();
  const isDark = mode === "dark";

  const [messages, setMessages] = useState<Message[]>(() => intelliSearchManager.getMessages());
  const [isLoading, setIsLoading] = useState<boolean>(() => intelliSearchManager.getIsLoading());
  const [showHistory, setShowHistory] = useState(false);
  const [historySessions, setHistorySessions] = useState<ChatSession[]>([]);
  const [openSession, setOpenSession] = useState<ChatSession | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  };

  useEffect(() => {
    const syncState = () => {
      setMessages([...intelliSearchManager.getMessages()]);
      setIsLoading(intelliSearchManager.getIsLoading());
    };

    syncState();
    const unsubscribe = intelliSearchManager.subscribe(syncState);
    return () => {
      unsubscribe();
    };
  }, []);

  useEffect(() => {
    scrollToBottom();
  }, [messages, isLoading]);

  const handleSend = (userText: string) => {
    intelliSearchManager.sendQuery(userText);
  };

  const handleClearHistory = () => {
    intelliSearchManager.clearHistory();
  };

  const handleOpenHistory = () => {
    setHistorySessions(intelliSearchManager.getSessionHistory());
    setOpenSession(null);
    setShowHistory(true);
  };

  return (
    <div
      style={{
        position: "relative",
        display: "flex",
        flexDirection: "column",
        height: "100%",
        maxHeight: "calc(100vh - 120px)",
        borderRadius: 16,
        background: isDark
          ? "linear-gradient(180deg, rgba(6, 12, 24, 0.95) 0%, rgba(8, 24, 38, 0.95) 100%)"
          : "linear-gradient(180deg, #ffffff 0%, #f8fafc 100%)",
        border: isDark
          ? "1px solid rgba(17, 193, 202, 0.2)"
          : "1px solid rgba(17, 193, 202, 0.3)",
        boxShadow: isDark
          ? "0 8px 32px rgba(0, 0, 0, 0.5)"
          : "0 8px 32px rgba(0, 0, 0, 0.08)",
        overflow: "hidden",
        transition: "all 0.25s ease",
      }}
    >
      {/* Header bar */}
      <div
        style={{
          padding: "14px 20px",
          borderBottom: isDark
            ? "1px solid rgba(17, 193, 202, 0.15)"
            : "1px solid rgba(17, 193, 202, 0.2)",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          background: isDark
            ? "rgba(17, 193, 202, 0.04)"
            : "rgba(17, 193, 202, 0.06)",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <div
            style={{
              width: 32,
              height: 32,
              borderRadius: 8,
              background: "rgba(17, 193, 202, 0.15)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              color: "#11c1ca",
              boxShadow: "0 0 10px rgba(17, 193, 202, 0.3)",
            }}
          >
            <Bot size={18} />
          </div>
          <div>
            <div style={{ fontSize: 14, fontWeight: 700, color: isDark ? "#f8fafc" : "#0f172a", letterSpacing: "0.5px" }}>
              INTELL-I SEARCH
            </div>
          </div>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <button
            onClick={handleOpenHistory}
            title="Chat History"
            style={{
              display: "flex",
              alignItems: "center",
              gap: 6,
              padding: "6px 12px",
              borderRadius: 8,
              fontSize: 11,
              fontWeight: 600,
              color: isDark ? "#94a3b8" : "#475569",
              background: isDark ? "rgba(30, 41, 59, 0.5)" : "rgba(241, 245, 249, 0.9)",
              border: isDark ? "1px solid rgba(148, 163, 184, 0.15)" : "1px solid rgba(203, 213, 225, 0.6)",
              cursor: "pointer",
              transition: "all 0.2s ease",
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.color = "#11c1ca";
              e.currentTarget.style.borderColor = "rgba(17, 193, 202, 0.3)";
              e.currentTarget.style.background = "rgba(17, 193, 202, 0.1)";
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.color = isDark ? "#94a3b8" : "#475569";
              e.currentTarget.style.borderColor = isDark ? "rgba(148, 163, 184, 0.15)" : "rgba(203, 213, 225, 0.6)";
              e.currentTarget.style.background = isDark ? "rgba(30, 41, 59, 0.5)" : "rgba(241, 245, 249, 0.9)";
            }}
          >
            <History size={13} />
            <span>History</span>
          </button>

          <button
            onClick={handleClearHistory}
            title="New Conversation"
            style={{
              display: "flex",
              alignItems: "center",
              gap: 6,
              padding: "6px 12px",
              borderRadius: 8,
              fontSize: 11,
              fontWeight: 600,
              color: isDark ? "#94a3b8" : "#475569",
              background: isDark ? "rgba(30, 41, 59, 0.5)" : "rgba(241, 245, 249, 0.9)",
              border: isDark ? "1px solid rgba(148, 163, 184, 0.15)" : "1px solid rgba(203, 213, 225, 0.6)",
              cursor: "pointer",
              transition: "all 0.2s ease",
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.color = "#ff4d4f";
              e.currentTarget.style.borderColor = "rgba(255, 77, 79, 0.3)";
              e.currentTarget.style.background = "rgba(255, 77, 79, 0.1)";
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.color = isDark ? "#94a3b8" : "#475569";
              e.currentTarget.style.borderColor = isDark ? "rgba(148, 163, 184, 0.15)" : "rgba(203, 213, 225, 0.6)";
              e.currentTarget.style.background = isDark ? "rgba(30, 41, 59, 0.5)" : "rgba(241, 245, 249, 0.9)";
            }}
          >
            <Trash2 size={13} />
            <span>New Chat</span>
          </button>
        </div>
      </div>

      {/* Messages area */}
      <div
        style={{
          flex: 1,
          overflowY: "auto",
          padding: "20px",
          display: "flex",
          flexDirection: "column",
          justifyContent: messages.length === 0 ? "center" : "flex-start",
          alignItems: messages.length === 0 ? "center" : "stretch",
        }}
      >
        {messages.length === 0 && (
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
              textAlign: "center",
              maxWidth: 420,
              padding: "24px 28px",
              borderRadius: 14,
              background: isDark
                ? "linear-gradient(180deg, rgba(15, 23, 42, 0.6) 0%, rgba(10, 16, 30, 0.7) 100%)"
                : "linear-gradient(180deg, rgba(248, 250, 252, 0.9) 0%, rgba(241, 245, 249, 0.9) 100%)",
              border: isDark
                ? "1px solid rgba(17, 193, 202, 0.2)"
                : "1px solid rgba(17, 193, 202, 0.25)",
              boxShadow: isDark
                ? "0 4px 20px rgba(0, 0, 0, 0.25)"
                : "0 4px 20px rgba(0, 0, 0, 0.04)",
              margin: "auto",
            }}
          >
            <div
              style={{
                width: 42,
                height: 42,
                borderRadius: 12,
                background: "rgba(17, 193, 202, 0.12)",
                border: "1px solid rgba(17, 193, 202, 0.3)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                color: "#11c1ca",
                marginBottom: 14,
                boxShadow: "0 0 12px rgba(17, 193, 202, 0.25)",
              }}
            >
              <Bot size={22} />
            </div>

            <div
              style={{
                fontSize: 15,
                fontWeight: 700,
                color: isDark ? "#f8fafc" : "#0f172a",
                marginBottom: 6,
                letterSpacing: "0.2px",
              }}
            >
              Hi, I’m INTELL-I SEARCH.
            </div>

            <div
              style={{
                fontSize: 13,
                fontWeight: 400,
                color: isDark ? "#94a3b8" : "#475569",
                lineHeight: 1.5,
              }}
            >
              Ask me about alerts, incidents, cameras, assets, or system activity.
            </div>
          </div>
        )}

        {messages.map((msg) => (
          <ChatMessage key={msg.id} message={msg} />
        ))}
        {isLoading && (
          <div style={{ display: "flex", gap: 10, alignItems: "center", margin: "10px 0", color: "#11c1ca", fontSize: 12 }}>
            <span style={{ width: 8, height: 8, borderRadius: "50%", background: "#11c1ca", animation: "pulse 1s infinite alternate" }} />
            <span>INTELL-I is querying C2 database and generating response...</span>
          </div>
        )}
        <div ref={messagesEndRef} />
      </div>

      {/* Footer input area */}
      <div
        style={{
          padding: "16px 20px",
          borderTop: isDark
            ? "1px solid rgba(17, 193, 202, 0.15)"
            : "1px solid rgba(17, 193, 202, 0.2)",
          background: isDark
            ? "rgba(6, 12, 24, 0.6)"
            : "rgba(248, 250, 252, 0.8)",
        }}
      >
        <ChatInput onSend={handleSend} isLoading={isLoading} />
        <SuggestedQuestions onSelect={handleSend} disabled={isLoading} />
      </div>

      {/* History panel overlay — read-only past sessions, kept out of the reload path on purpose */}
      {showHistory && (
        <div
          onClick={() => setShowHistory(false)}
          style={{
            position: "absolute",
            inset: 0,
            background: "rgba(0, 0, 0, 0.55)",
            display: "flex",
            alignItems: "stretch",
            justifyContent: "flex-end",
            zIndex: 20,
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              width: "min(360px, 90%)",
              height: "100%",
              background: isDark ? "#0b1523" : "#ffffff",
              borderLeft: isDark ? "1px solid rgba(17, 193, 202, 0.2)" : "1px solid rgba(17, 193, 202, 0.3)",
              display: "flex",
              flexDirection: "column",
            }}
          >
            <div
              style={{
                padding: "14px 16px",
                borderBottom: isDark ? "1px solid rgba(148, 163, 184, 0.15)" : "1px solid rgba(203, 213, 225, 0.6)",
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: 8, color: isDark ? "#f8fafc" : "#0f172a" }}>
                {openSession && (
                  <button
                    onClick={() => setOpenSession(null)}
                    style={{ display: "flex", background: "none", border: "none", color: "inherit", cursor: "pointer", padding: 2 }}
                    title="Back to session list"
                  >
                    <ChevronLeft size={18} />
                  </button>
                )}
                <span style={{ fontSize: 13, fontWeight: 700 }}>
                  {openSession ? "Session Transcript" : "Chat History"}
                </span>
              </div>
              <button
                onClick={() => setShowHistory(false)}
                style={{ display: "flex", background: "none", border: "none", color: isDark ? "#94a3b8" : "#475569", cursor: "pointer", padding: 2 }}
                title="Close"
              >
                <X size={18} />
              </button>
            </div>

            <div style={{ flex: 1, overflowY: "auto", padding: openSession ? "12px 16px" : "8px" }}>
              {!openSession && historySessions.length === 0 && (
                <div style={{ padding: "24px 16px", textAlign: "center", color: isDark ? "#64748b" : "#94a3b8", fontSize: 12 }}>
                  No past conversations yet. Once you start a new chat, this one will be saved here.
                </div>
              )}

              {!openSession &&
                historySessions.map((session) => {
                  const firstUserMsg = session.messages.find((m) => m.sender === "user");
                  return (
                    <button
                      key={session.id}
                      onClick={() => setOpenSession(session)}
                      style={{
                        width: "100%",
                        textAlign: "left",
                        padding: "12px",
                        marginBottom: 6,
                        borderRadius: 10,
                        border: isDark ? "1px solid rgba(148, 163, 184, 0.12)" : "1px solid rgba(203, 213, 225, 0.5)",
                        background: isDark ? "rgba(255,255,255,0.03)" : "rgba(248, 250, 252, 0.8)",
                        cursor: "pointer",
                        display: "block",
                      }}
                    >
                      <div style={{ fontSize: 10, fontWeight: 600, color: "#11c1ca", marginBottom: 4 }}>
                        {new Date(session.startedAt).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}
                      </div>
                      <div
                        style={{
                          fontSize: 12,
                          color: isDark ? "#e2e8f0" : "#1e293b",
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          whiteSpace: "nowrap",
                        }}
                      >
                        {firstUserMsg?.text || "(empty conversation)"}
                      </div>
                      <div style={{ fontSize: 10, color: isDark ? "#64748b" : "#94a3b8", marginTop: 2 }}>
                        {session.messages.length} message{session.messages.length === 1 ? "" : "s"}
                      </div>
                    </button>
                  );
                })}

              {openSession && openSession.messages.map((msg) => <ChatMessage key={msg.id} message={msg} />)}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
