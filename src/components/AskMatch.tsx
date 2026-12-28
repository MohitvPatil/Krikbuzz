"use client";

import { memo, useEffect, useRef, useState } from "react";
import { Mic, MicOff, Send } from "lucide-react";
import { safeJson } from "@/lib/safe-json";

interface AskMatchProps {
  matchId: string;
}

interface SpeechRecognitionInstance {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

const SUGGESTIONS = [
  "Who is the top scorer?",
  "Who has taken the most wickets?",
  "What is the current run rate?",
];

export const AskMatch = memo(function AskMatch({ matchId }: AskMatchProps) {
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [listening, setListening] = useState(false);
  const [voiceSupported, setVoiceSupported] = useState(false);
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);

  useEffect(() => {
    if (typeof window !== "undefined") {
      const win = window as unknown as {
        SpeechRecognition?: new () => SpeechRecognitionInstance;
        webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
      };
      setVoiceSupported(
        Boolean(win.SpeechRecognition || win.webkitSpeechRecognition)
      );
    }
  }, []);

  async function askQuestion(qText: string) {
    const trimmed = qText.trim();
    if (!trimmed) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/matches/${encodeURIComponent(matchId)}/ask`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ question: trimmed }),
        }
      );
      const data = await safeJson<{ answer?: string; error?: string }>(res);
      if (!res.ok || !data?.answer) {
        setError(data?.error || "Could not answer question");
        return;
      }
      setAnswer(data.answer);
    } catch {
      setError("Network error querying match data");
    } finally {
      setLoading(false);
    }
  }

  function toggleVoice() {
    if (listening && recognitionRef.current) {
      recognitionRef.current.stop();
      setListening(false);
      return;
    }

    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionInstance;
      webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
    };
    const SpeechRec = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!SpeechRec) return;

    const rec = new SpeechRec();
    rec.lang = "en-IN";
    rec.interimResults = false;
    rec.maxAlternatives = 1;

    rec.onresult = (event) => {
      const transcript = event.results?.[0]?.[0]?.transcript || "";
      if (transcript) {
        setQuestion(transcript);
        void askQuestion(transcript);
      }
    };
    rec.onerror = () => setListening(false);
    rec.onend = () => setListening(false);

    recognitionRef.current = rec;
    setListening(true);
    rec.start();
  }

  return (
    <section
      aria-label="Ask the match"
      className="rounded-md border border-gray-300 bg-white"
    >
      <div className="flex items-center justify-between border-b border-gray-200 bg-gray-50 px-4 py-2.5">
        <h3 className="text-xs font-bold uppercase tracking-wide text-gray-700">
          Ask the Match
        </h3>
        <span className="text-[11px] text-gray-500">Live match stats</span>
      </div>

      <div className="p-4">
        <div className="flex flex-wrap gap-1.5">
          {SUGGESTIONS.map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => {
                setQuestion(s);
                void askQuestion(s);
              }}
              className="rounded border border-gray-300 bg-gray-50 px-2.5 py-1 text-[11px] text-gray-700 hover:border-[#007a5e] hover:bg-white"
            >
              {s}
            </button>
          ))}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void askQuestion(question);
          }}
          className="mt-3 flex gap-2"
        >
          <label htmlFor="ask-match-input" className="sr-only">
            Ask a question about the match
          </label>
          <input
            id="ask-match-input"
            type="text"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="Ask about top scorer, wickets, run rate..."
            className="min-w-0 flex-1 rounded border border-gray-300 bg-white px-3 py-1.5 text-sm text-gray-900 placeholder-gray-400 focus:border-[#007a5e] focus:outline-none"
          />
          {voiceSupported && (
            <button
              type="button"
              onClick={toggleVoice}
              aria-label={listening ? "Stop voice input" : "Ask by voice"}
              title={listening ? "Listening..." : "Ask by voice"}
              className={`inline-flex items-center justify-center rounded border px-2.5 py-1.5 ${
                listening
                  ? "border-red-600 bg-red-600 text-white"
                  : "border-gray-300 bg-white text-gray-700 hover:border-[#007a5e]"
              }`}
            >
              {listening ? (
                <MicOff className="h-4 w-4" />
              ) : (
                <Mic className="h-4 w-4" />
              )}
            </button>
          )}
          <button
            type="submit"
            disabled={loading}
            aria-label="Submit question"
            className="inline-flex items-center justify-center rounded bg-[#007a5e] px-3 py-1.5 text-white hover:bg-[#00634c] disabled:opacity-50"
          >
            <Send className="h-4 w-4" />
          </button>
        </form>

        {loading && (
          <p className="mt-3 text-xs text-gray-500">Checking match data...</p>
        )}
        {error && (
          <div
            role="alert"
            className="mt-3 rounded border border-red-300 bg-red-50 px-3 py-2 text-xs text-red-700"
          >
            {error}
          </div>
        )}
        {answer && !loading && (
          <div className="mt-3 rounded border border-gray-200 bg-gray-50 p-3 text-xs leading-relaxed text-gray-800">
            {answer}
          </div>
        )}
      </div>
    </section>
  );
});
