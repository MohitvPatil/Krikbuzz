"use client";

import { memo, useEffect, useRef, useState } from "react";
import { Send } from "lucide-react";
import type { AuthUser, ChatMessage } from "@/lib/cricket/types";
import { safeJson } from "@/lib/safe-json";

interface ChatPanelProps {
  matchId: string;
  messages: ChatMessage[];
  token: string | null;
  user: AuthUser | null;
  onRequireAuth: () => void;
}

export const ChatPanel = memo(function ChatPanel({
  matchId,
  messages,
  token,
  user,
  onRequireAuth,
}: ChatPanelProps) {
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = listRef.current;
    if (!el) return;
    const nearBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 64;
    if (nearBottom) {
      el.scrollTop = el.scrollHeight;
    }
  }, [messages.length]);

  async function handleSend(e: React.FormEvent) {
    e.preventDefault();
    if (!user || !token) {
      onRequireAuth();
      return;
    }
    const trimmed = text.trim();
    if (!trimmed) return;

    setError(null);
    setSending(true);
    try {
      const res = await fetch(
        `/api/matches/${encodeURIComponent(matchId)}/chat`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ text: trimmed }),
        }
      );
      const data = await safeJson<{ error?: string }>(res);
      if (!res.ok) {
        setError(data?.error || "Message rejected");
        return;
      }
      setText("");
    } catch {
      setError("Network error sending message");
    } finally {
      setSending(false);
    }
  }

  return (
    <section
      aria-label="Live fan chat"
      className="flex h-[380px] flex-col rounded-md border border-gray-300 bg-white"
    >
      <div className="flex items-center justify-between border-b border-gray-200 bg-gray-50 px-4 py-2.5">
        <h3 className="text-xs font-bold uppercase tracking-wide text-gray-700">
          Fan Chat
        </h3>
        <span className="text-[11px] text-gray-500">Live room</span>
      </div>

      <div
        ref={listRef}
        className="flex-1 divide-y divide-gray-100 overflow-y-auto px-4"
        aria-live="polite"
      >
        {messages.length === 0 ? (
          <p className="py-10 text-center text-xs text-gray-500">
            No messages yet.
          </p>
        ) : (
          messages.map((m) => (
            <div key={m.id} className="py-2 text-xs">
              <span className="font-bold text-gray-900">{m.userName}:</span>{" "}
              <span className="text-gray-700">{m.text}</span>
            </div>
          ))
        )}
      </div>

      {error && (
        <div
          role="alert"
          className="mx-3 mb-2 rounded border border-red-300 bg-red-50 px-3 py-1.5 text-xs text-red-700"
        >
          {error}
        </div>
      )}

      <form
        onSubmit={handleSend}
        className="flex gap-2 border-t border-gray-200 bg-gray-50 p-2.5"
      >
        <label htmlFor="chat-input" className="sr-only">
          Send a chat message
        </label>
        <input
          id="chat-input"
          type="text"
          value={text}
          onChange={(e) => setText(e.target.value)}
          maxLength={500}
          placeholder={user ? "Write a message..." : "Sign in to chat"}
          className="min-w-0 flex-1 rounded border border-gray-300 bg-white px-3 py-1.5 text-sm text-gray-900 placeholder-gray-400 focus:border-[#007a5e] focus:outline-none"
        />
        <button
          type="submit"
          disabled={sending}
          aria-label="Send chat message"
          className="inline-flex items-center justify-center rounded bg-[#007a5e] px-3 py-1.5 text-white hover:bg-[#00634c] disabled:opacity-50"
        >
          <Send className="h-4 w-4" />
        </button>
      </form>
    </section>
  );
});
