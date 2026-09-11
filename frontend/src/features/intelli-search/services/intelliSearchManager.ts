import { SourceInfo, AlertDetail, AssetDetail, ChatResponse, postIntelliSearchChat } from "./intelliSearchApi";
import { Message } from "../components/ChatMessage";

const HISTORY_KEY = "intelli-search-sessions";
const MAX_SESSIONS = 20;

export interface ChatSession {
  id: string;
  startedAt: string;
  messages: Message[];
}

class IntelliSearchManager {
  // A fresh sessionId is generated once per page load (this module is re-executed
  // on a hard reload, but not on in-app navigation) — that's what makes a reload
  // start a new conversation while SPA navigation keeps the current one.
  private sessionId: string = `session-${Date.now()}`;
  private messages: Message[] = [];
  private isLoading: boolean = false;
  private subscribers: Set<() => void> = new Set();

  private loadSessions(): ChatSession[] {
    try {
      const stored = localStorage.getItem(HISTORY_KEY);
      if (!stored) return [];
      const parsed = JSON.parse(stored);
      return Array.isArray(parsed) ? parsed : [];
    } catch (err) {
      console.error("[INTELL-I Manager] Failed to load session history", err);
      return [];
    }
  }

  private saveSessions(sessions: ChatSession[]) {
    try {
      localStorage.setItem(HISTORY_KEY, JSON.stringify(sessions.slice(-MAX_SESSIONS)));
    } catch (err) {
      console.error("[INTELL-I Manager] Failed to save session history", err);
    }
  }

  // Upserts the current in-progress conversation into the persisted history so
  // it survives a reload/tab-close, without ever restoring it back into the
  // live chat view on load — that's what keeps "clear on reload" and "history
  // button" both true at once.
  private archiveCurrentSession() {
    if (this.messages.length === 0) return;
    const sessions = this.loadSessions();
    const existingIdx = sessions.findIndex((s) => s.id === this.sessionId);
    const record: ChatSession = {
      id: this.sessionId,
      startedAt: sessions[existingIdx]?.startedAt || new Date().toISOString(),
      messages: this.messages,
    };
    if (existingIdx >= 0) {
      sessions[existingIdx] = record;
    } else {
      sessions.push(record);
    }
    this.saveSessions(sessions);
  }

  private notify() {
    this.archiveCurrentSession();
    this.subscribers.forEach((callback) => {
      try {
        callback();
      } catch (err) {
        console.error("[INTELL-I Manager] Subscriber callback error", err);
      }
    });
  }

  public subscribe(callback: () => void): () => void {
    this.subscribers.add(callback);
    return () => {
      this.subscribers.delete(callback);
    };
  }

  public getMessages(): Message[] {
    return this.messages;
  }

  public getIsLoading(): boolean {
    return this.isLoading;
  }

  public getSessionHistory(): ChatSession[] {
    return this.loadSessions()
      .filter((s) => s.id !== this.sessionId)
      .sort((a, b) => new Date(b.startedAt).getTime() - new Date(a.startedAt).getTime());
  }

  public async sendQuery(userText: string): Promise<void> {
    if (this.isLoading || !userText || !userText.trim()) return;

    const trimmedText = userText.trim();
    const timeStr = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

    const userMsg: Message = {
      id: `user-${Date.now()}`,
      sender: "user",
      text: trimmedText,
      timestamp: timeStr,
    };

    const history = this.messages.slice(-6).map((m) => ({
      role: m.sender === "user" ? ("user" as const) : ("assistant" as const),
      content: m.text,
    }));

    this.messages = [...this.messages, userMsg];
    this.isLoading = true;
    this.notify();

    try {
      const result: ChatResponse = await postIntelliSearchChat(trimmedText, history);
      const aiTimeStr = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

      const hasItems = (result.alerts && result.alerts.length > 0) || (result.assets && result.assets.length > 0);

      if (result.error && !hasItems) {
        const errorMsg: Message = {
          id: `ai-err-${Date.now()}`,
          sender: "ai",
          text: result.answer || result.error,
          timestamp: aiTimeStr,
          sources: result.sources,
          isError: true,
          alerts: result.alerts,
          assets: result.assets,
          total_count: result.total_count,
          total_alerts_count: result.total_alerts_count,
          total_assets_count: result.total_assets_count,
          has_more: result.has_more,
          is_map_only: result.is_map_only,
          is_graph_only: result.is_graph_only,
          graph_data: result.graph_data,
          offset: result.offset,
        };
        this.messages = [...this.messages, errorMsg];
      } else {
        const aiMsg: Message = {
          id: `ai-${Date.now()}`,
          sender: "ai",
          text: result.answer,
          timestamp: aiTimeStr,
          sources: result.sources,
          isError: false,
          alerts: result.alerts,
          assets: result.assets,
          total_count: result.total_count,
          total_alerts_count: result.total_alerts_count,
          total_assets_count: result.total_assets_count,
          has_more: result.has_more,
          is_map_only: result.is_map_only,
          is_graph_only: result.is_graph_only,
          graph_data: result.graph_data,
          offset: result.offset,
        };
        this.messages = [...this.messages, aiMsg];
      }
    } catch (err: any) {
      const errorText = err?.response?.data?.detail || err?.message || "Failed to reach INTELL-I Search backend service.";
      const errorMsg: Message = {
        id: `ai-err-${Date.now()}`,
        sender: "ai",
        text: `Error: ${errorText}`,
        timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
        isError: true,
      };
      this.messages = [...this.messages, errorMsg];
    } finally {
      this.isLoading = false;
      this.notify();
    }
  }

  // Starts a brand new conversation (new sessionId), leaving the just-finished
  // one in history untouched.
  public clearHistory(): void {
    this.messages = [];
    this.isLoading = false;
    this.sessionId = `session-${Date.now()}`;
    this.subscribers.forEach((callback) => {
      try {
        callback();
      } catch (err) {
        console.error("[INTELL-I Manager] Subscriber callback error", err);
      }
    });
  }
}

export const intelliSearchManager = new IntelliSearchManager();
