import { useEffect, useRef, useState } from "react";
import {
  Bot,
  ExternalLink,
  FileText,
  RotateCcw,
  Send,
  ShieldCheck,
  Sparkles,
  X,
  AlertTriangle,
  Calendar,
} from "lucide-react";

export type AssistantNotice = {
  id: string;
  title: string;
  department: string;
  regulation: string;
  category: string;
  publication_date: string;
  collection_date: string;
  url: string;
  source_page: string;
};

export type AssistantComparedDoc = {
  id: string;
  title: string;
  reg: string;
  dept: string;
  code: string;
  type: string;
  credits: string;
  ltpc: string;
  units: string[];
  url: string;
};

export type AssistantSource = {
  id: string;
  title: string;
  category: string;
  documentType: string;
  department: string;
  regulation: string;
  subjectCode: string;
  year: string;
  format: string;
  verificationStatus: string;
  publicationDate: string;
  pdfUrl: string;
  sourcePage: string;
};

export type ChatMessage = {
  id: string;
  role: "user" | "assistant";
  text: string;
  status?: string;
  sourceLabel?: string;
  sourceUrl?: string;
  pdfUrl?: string;
  source?: AssistantSource;
  notices?: AssistantNotice[];
  comparedDocs?: AssistantComparedDoc[];
  alternatives?: Array<{
    id: string;
    title: string;
    reg: string;
    dept: string;
    code: string;
    type: string;
    url: string;
    note: string;
  }> | undefined;
  assumptions?: string[];
  error?: boolean;
};

const QUICK_PROMPTS = [
  "R24 CS215 syllabus",
  "CS215 syllabus",
  "R24 B.Tech attendance rules",
  "Show latest examination notifications",
  "Compare R24 CS215 and R24 CS216",
  "What is the B.Tech tuition fee?",
  "Academic Calendar",
  "Hostel & bus fee",
];

type Props = {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  queuedPrompt: string | null;
  onQueuedPromptConsumed: () => void;
  onPreviewUrl?: (title: string, url: string) => void;
  inline?: boolean;
};

function renderMessageText(text: string) {
  if (!text.includes("\n|")) return text;
  const lines = text.split("\n");
  const blocks: Array<{ kind: "text"; content: string } | { kind: "table"; headers: string[]; rows: string[][] }> = [];
  let i = 0;
  let textBuf: string[] = [];

  const flushText = () => {
    if (textBuf.length > 0) {
      blocks.push({ kind: "text", content: textBuf.join("\n") });
      textBuf = [];
    }
  };

  while (i < lines.length) {
    const line = lines[i] ?? "";
    const next = lines[i + 1] ?? "";
    if (
      line.trim().startsWith("|") &&
      line.trim().endsWith("|") &&
      /^\|[\s\-:|]+\|$/.test(next.trim())
    ) {
      flushText();
      const splitRow = (r: string) =>
        r.trim().slice(1, -1).split("|").map((cell) => cell.trim());
      const headers = splitRow(line);
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length) {
        const rl = (lines[i] ?? "").trim();
        if (!rl.startsWith("|") || !rl.endsWith("|")) break;
        rows.push(splitRow(rl));
        i++;
      }
      blocks.push({ kind: "table", headers, rows });
      continue;
    }
    textBuf.push(line);
    i++;
  }
  flushText();

  if (!blocks.some((b) => b.kind === "table")) return text;
  return blocks.map((b, bi) => {
    if (b.kind === "text") {
      const trimmed = b.content.trim();
      return trimmed.length > 0 ? (
        <div key={`t-${bi}`} className={bi > 0 ? "mt-2.5 font-semibold text-[#0d2a5c]" : ""}>
          {trimmed}
        </div>
      ) : null;
    }
    return (
      <div key={`tbl-${bi}`} className="my-1.5 max-w-full overflow-x-auto rounded-lg border border-slate-200 bg-white">
        <table className="w-full border-collapse text-left text-[11.5px] leading-snug">
          <thead>
            <tr className="bg-[#0d2a5c] text-white">
              {b.headers.map((h, hi) => (
                <th key={hi} className="whitespace-nowrap px-2 py-1.5 font-semibold">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {b.rows.map((row, ri) => (
              <tr key={ri} className={ri % 2 === 1 ? "bg-slate-50" : "bg-white"}>
                {row.map((cell, ci) => (
                  <td
                    key={ci}
                    className={`border-t border-slate-100 px-2 py-1.5 align-top ${ci === 0 ? "whitespace-nowrap font-semibold text-[#0d2a5c]" : ci >= 2 ? "whitespace-nowrap" : ""}`}
                  >
                    {cell}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  });
}

export function RivaAssistant({
  open,
  onOpenChange,
  queuedPrompt,
  onQueuedPromptConsumed,
  onPreviewUrl,
  inline = false,
}: Props) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const bodyRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (bodyRef.current) {
      bodyRef.current.scrollTop = messages.length === 0 ? 0 : bodyRef.current.scrollHeight;
    }
  }, [messages, busy]);

  useEffect(() => {
    if (open && !inline) {
      const t = setTimeout(() => inputRef.current?.focus(), 160);
      return () => clearTimeout(t);
    }
    return undefined;
  }, [open, inline]);

  useEffect(() => {
    if (!open || inline) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onOpenChange(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, inline, onOpenChange]);

  async function sendQuestion(raw: string) {
    const q = raw.trim();
    if (!q || busy) return;
    setBusy(true);
    setInput("");
    const userMsg: ChatMessage = {
      id: `u-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      role: "user",
      text: q,
    };
    const nextHistory = [...messages, userMsg].slice(-10).map((m) => ({
      role: m.role,
      text: m.text,
    }));
    setMessages((prev) => [...prev, userMsg]);

    try {
      const res = await fetch("/api/public/ask", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question: q, history: nextHistory }),
      });
      const data = (await res.json().catch(() => null)) as Record<string, unknown> | null;
      if (!res.ok || !data) {
        setMessages((prev) => [
          ...prev,
          {
            id: `e-${Date.now()}`,
            role: "assistant",
            text:
              (typeof data?.["error"] === "string" && data["error"]) ||
              `The assistant could not process that request (HTTP ${res.status}). Please try again.`,
            error: true,
          },
        ]);
      } else {
        const botMsg: ChatMessage = {
          id: `a-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          role: "assistant",
          text: typeof data["answer"] === "string" ? data["answer"] : "No answer returned.",
          ...(typeof data["status"] === "string" ? { status: data["status"] } : {}),
          ...(typeof data["sourceLabel"] === "string" ? { sourceLabel: data["sourceLabel"] } : {}),
          ...(typeof data["sourceUrl"] === "string" ? { sourceUrl: data["sourceUrl"] } : {}),
          ...(typeof data["pdfUrl"] === "string" ? { pdfUrl: data["pdfUrl"] } : {}),
          ...(data["source"] && typeof data["source"] === "object"
            ? { source: data["source"] as AssistantSource }
            : {}),
          ...(Array.isArray(data["notices"])
            ? { notices: data["notices"] as AssistantNotice[] }
            : {}),
          ...(Array.isArray(data["comparedDocs"])
            ? { comparedDocs: data["comparedDocs"] as AssistantComparedDoc[] }
            : {}),
          ...(Array.isArray(data["alternatives"])
            ? { alternatives: data["alternatives"] as ChatMessage["alternatives"] }
            : {}),
          ...(Array.isArray(data["assumptions"])
            ? { assumptions: data["assumptions"] as string[] }
            : {}),
        };
        setMessages((prev) => [...prev, botMsg]);
      }
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          id: `err-${Date.now()}`,
          role: "assistant",
          text: "I couldn't reach the RIVA assistant service right now. Please check your connection and try again.",
          error: true,
        },
      ]);
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    if (queuedPrompt && queuedPrompt.trim()) {
      const p = queuedPrompt;
      onQueuedPromptConsumed();
      void sendQuestion(p);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [queuedPrompt]);

  const panelContent = (
    <div className="flex h-full w-full min-w-0 flex-col overflow-x-hidden bg-white">
      {/* Header */}
      <div className="flex shrink-0 items-center gap-2.5 bg-[#0d2a5c] px-4 py-3 text-white">
        <img
          src="/rasa-assistant.png"
          alt="RIVA"
          className="h-8 w-8 rounded-full bg-white object-contain p-0.5"
        />
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 text-sm font-extrabold leading-tight">
            <span>RIVA Assistant</span>
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-300" />
          </div>
          <div className="text-[10.5px] text-white/80">
            Strict Regulation + Code + Type Retrieval
          </div>
        </div>
        <div className="ml-auto flex items-center gap-2">
          <span className="hidden items-center gap-1.5 text-xs text-white/90 sm:flex">
            <span className="h-2 w-2 rounded-full bg-emerald-400 ring-2 ring-emerald-400/30" />
            Online
          </span>
          {messages.length > 0 && (
            <button
              type="button"
              onClick={() => setMessages([])}
              title="Reset conversation"
              className="rounded-md p-1.5 text-white/85 transition hover:bg-white/15 hover:text-white"
            >
              <RotateCcw className="h-4 w-4" />
            </button>
          )}
          {!inline && (
            <button
              type="button"
              onClick={() => onOpenChange(false)}
              aria-label="Close RIVA assistant"
              className="rounded-md p-1.5 text-white/90 transition hover:bg-white/15"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      {/* Body */}
      <div ref={bodyRef} className="min-w-0 flex-1 overflow-y-auto overflow-x-hidden p-4">
        {messages.length === 0 && (
          <div className="space-y-3">
            <div className="flex items-start gap-2.5">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#e8f0fb] text-[#0d2a5c]">
                <Sparkles className="h-4 w-4" />
              </div>
              <div>
                <p className="text-sm font-extrabold text-[#0d2a5c]">
                  Namaste! I&apos;m RIVA — RVRJC Intelligent Virtual Assistant.
                </p>
                <p className="mt-1 text-xs leading-relaxed text-slate-600">
                  Every academic document answer strictly enforces{" "}
                  <strong className="text-[#0d2a5c]">
                    Regulation + Subject Code + Document Type
                  </strong>
                  . I will ask to clarify rather than substitute R24 for R20, CS215 for CS216,
                  or Theory for Lab.
                </p>
              </div>
            </div>
            <div>
              <div className="mb-2 text-[10.5px] font-bold tracking-widest text-slate-500">
                TRY ASKING
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {QUICK_PROMPTS.map((qp) => (
                  <button
                    key={qp}
                    type="button"
                    onClick={() => void sendQuestion(qp)}
                    className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-left text-xs font-semibold text-[#0d2a5c] transition hover:border-[#9db8e0] hover:bg-[#e8f0fb]"
                  >
                    <Bot className="h-3.5 w-3.5 shrink-0 text-[#e2761b]" />
                    <span className="truncate">{qp}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        <div className="mt-2 flex flex-col gap-3">
          {messages.map((m) => (
            <div
              key={m.id}
              className={`flex flex-col ${m.role === "user" ? "items-end" : "items-start"}`}
            >
              <div
                className={`min-w-0 max-w-[92%] whitespace-pre-wrap break-words [overflow-wrap:anywhere] rounded-2xl px-3.5 py-2.5 text-[13px] leading-relaxed ${
                  m.role === "user"
                    ? "rounded-br-sm bg-[#0d2a5c] text-white"
                    : m.error
                      ? "rounded-bl-sm border border-red-200 bg-red-50 text-red-900"
                      : m.status === "clarification_needed"
                        ? "rounded-bl-sm border border-amber-200 bg-amber-50 text-slate-900"
                        : "rounded-bl-sm bg-slate-100 text-slate-900"
                }`}
              >
                {m.status === "clarification_needed" && (
                  <div className="mb-1 flex items-center gap-1 text-[11px] font-bold text-amber-800">
                    <AlertTriangle className="h-3.5 w-3.5" />
                    Clarification needed (strict academic retrieval)
                  </div>
                )}
                {m.role === "assistant" ? renderMessageText(m.text) : m.text}

                {/* Source Metadata Badge */}
                {m.source && (
                  <div className="mt-2.5 flex flex-wrap gap-1.5 text-[10.5px] font-bold">
                    {m.source.regulation && (
                      <span className="rounded-md bg-[#0d2a5c]/10 px-1.5 py-0.5 text-[#0d2a5c]">
                        {m.source.regulation}
                      </span>
                    )}
                    {m.source.department && (
                      <span className="rounded-md bg-slate-200 px-1.5 py-0.5 text-slate-800">
                        {m.source.department}
                      </span>
                    )}
                    {m.source.subjectCode && (
                      <span className="rounded-md bg-orange-100 px-1.5 py-0.5 text-orange-900">
                        {m.source.subjectCode}
                      </span>
                    )}
                    <span className="rounded-md bg-white px-1.5 py-0.5 text-slate-700 ring-1 ring-slate-200">
                      {m.source.documentType}
                    </span>
                    <span
                      className={`rounded-md px-1.5 py-0.5 ${
                        m.source.verificationStatus === "verified_official"
                          ? "bg-emerald-100 text-emerald-800"
                          : "bg-amber-100 text-amber-800"
                      }`}
                    >
                      {m.source.verificationStatus === "verified_official"
                        ? "Verified Official"
                        : "Unverified"}
                    </span>
                  </div>
                )}

                {/* Inline Comparison Cards */}
                {m.comparedDocs && m.comparedDocs.length > 0 && (
                  <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {m.comparedDocs.map((cd) => (
                      <div
                        key={cd.id}
                        className="rounded-lg border border-slate-200 bg-white p-2.5 text-xs"
                      >
                        <div className="font-bold text-[#0d2a5c]">
                          {cd.reg} · {cd.code}
                        </div>
                        <div className="mt-0.5 font-medium text-slate-700">{cd.title}</div>
                        {(cd.ltpc || cd.credits) && (
                          <div className="mt-1 text-[11px] text-slate-500">
                            {cd.ltpc ? `L-T-P-C: ${cd.ltpc}` : ""}{" "}
                            {cd.credits ? `· Credits: ${cd.credits}` : ""}
                          </div>
                        )}
                        {cd.url && (
                          <a
                            href={cd.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="mt-1.5 inline-flex items-center gap-1 font-bold text-[#0d2a5c] hover:underline"
                          >
                            Open Official <ExternalLink className="h-3 w-3" />
                          </a>
                        )}
                      </div>
                    ))}
                  </div>
                )}

                {/* Inline Notice Cards */}
                {m.notices && m.notices.length > 0 && (
                  <div className="mt-2.5 space-y-1.5">
                    {m.notices.slice(0, 6).map((n) => (
                      <a
                        key={n.id}
                        href={n.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="block rounded-lg border border-slate-200 bg-white p-2 text-xs transition hover:border-[#0d2a5c]"
                      >
                        <div className="font-semibold text-slate-900">{n.title.slice(0, 120)}</div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[10.5px] text-slate-500">
                          <span>{n.department}</span>
                          {n.regulation && <span>· {n.regulation}</span>}
                          <span className="inline-flex items-center gap-0.5">
                            <Calendar className="h-3 w-3" />
                            {n.publication_date
                              ? `Published: ${n.publication_date}`
                              : `Collected: ${n.collection_date}`}
                          </span>
                        </div>
                      </a>
                    ))}
                  </div>
                )}

                {/* Labelled Non-Substitute Alternatives */}
                {m.alternatives && m.alternatives.length > 0 && (
                  <div className="mt-2.5 rounded-lg border border-slate-200 bg-white/80 p-2 text-[11px] text-slate-600">
                    <div className="font-bold text-slate-700">
                      Related entries (NOT substituted as answer):
                    </div>
                    {m.alternatives.map((alt) => (
                      <div key={alt.id} className="mt-1 flex items-center justify-between gap-2">
                        <span className="truncate">
                          {alt.reg} {alt.code} — {alt.type} ({alt.title.slice(0, 48)})
                        </span>
                      </div>
                    ))}
                  </div>
                )}

                {/* Action links */}
                {(m.pdfUrl || m.sourceUrl) && m.role === "assistant" && (
                  <div className="mt-2.5 flex flex-wrap gap-2">
                    {m.pdfUrl && onPreviewUrl && (
                      <button
                        type="button"
                        onClick={() =>
                          onPreviewUrl(m.source?.title ?? "Official RVRJC Document", m.pdfUrl!)
                        }
                        className="inline-flex items-center gap-1 rounded-lg bg-[#0d2a5c] px-2.5 py-1.5 text-[11.5px] font-bold text-white transition hover:bg-[#091f45]"
                      >
                        <FileText className="h-3.5 w-3.5" />
                        Preview
                      </button>
                    )}
                    <a
                      href={m.pdfUrl || m.sourceUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 rounded-lg border border-[#c9d6ea] bg-white px-2.5 py-1.5 text-[11.5px] font-bold text-[#0d2a5c] transition hover:bg-[#e8f0fb]"
                    >
                      {m.sourceLabel || "Open Official Source"}
                      <ExternalLink className="h-3 w-3" />
                    </a>
                    {m.source?.sourcePage && m.source.sourcePage !== (m.pdfUrl || m.sourceUrl) && (
                      <a
                        href={m.source.sourcePage}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11.5px] font-semibold text-slate-600 hover:text-[#0d2a5c]"
                      >
                        Source Page
                      </a>
                    )}
                  </div>
                )}
              </div>
            </div>
          ))}

          {busy && (
            <div className="flex items-center gap-1.5 self-start rounded-2xl bg-slate-100 px-4 py-3">
              <span className="h-2 w-2 animate-bounce rounded-full bg-slate-400" />
              <span className="h-2 w-2 animate-bounce rounded-full bg-slate-400 [animation-delay:0.15s]" />
              <span className="h-2 w-2 animate-bounce rounded-full bg-slate-400 [animation-delay:0.3s]" />
            </div>
          )}
        </div>
      </div>

      {/* Composer */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void sendQuestion(input);
        }}
        className="flex shrink-0 items-center gap-2 border-t border-slate-200 bg-white px-3 py-2.5"
      >
        <input
          ref={inputRef}
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="e.g. R24 CS215 syllabus, latest exam notices..."
          maxLength={600}
          className="min-w-0 flex-1 rounded-full border border-slate-200 bg-slate-50 px-4 py-2 text-sm outline-none transition focus:border-[#0d2a5c] focus:bg-white"
        />
        <button
          type="submit"
          disabled={busy || !input.trim()}
          aria-label="Send message"
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#0d2a5c] text-white transition hover:bg-[#091f45] disabled:opacity-50"
        >
          <Send className="h-4 w-4" />
        </button>
      </form>
      <div className="shrink-0 border-t border-slate-100 bg-slate-50 px-3 py-1.5 text-center text-[10.5px] text-slate-500">
        RIVA Grounded Assistant · Only official RVRJC documents ·{" "}
        <a
          href="https://rvrjcce.ac.in"
          target="_blank"
          rel="noopener noreferrer"
          className="font-bold text-[#0d2a5c] hover:underline"
        >
          rvrjcce.ac.in
        </a>
      </div>
    </div>
  );

  if (inline) {
    return (
      <div className="h-[620px] overflow-hidden rounded-2xl border border-slate-200 shadow-sm">
        {panelContent}
      </div>
    );
  }

  return (
    <>
      {open && (
        <div
          className="fixed inset-0 z-40 bg-[#091f45]/45 backdrop-blur-[1px] sm:pointer-events-none sm:bg-transparent sm:backdrop-blur-none"
          onClick={() => onOpenChange(false)}
        />
      )}
      <div
        role="dialog"
        aria-label="RIVA AI Assistant"
        className={`fixed inset-x-2 bottom-2 z-50 flex h-[82dvh] max-h-[700px] min-w-0 max-w-[calc(100vw-1rem)] flex-col overflow-hidden rounded-2xl bg-white shadow-2xl transition-all duration-200 sm:inset-x-auto sm:bottom-4 sm:right-4 sm:h-[76vh] sm:w-[min(94vw,680px)] ${
          open
            ? "pointer-events-auto translate-y-0 scale-100 opacity-100"
            : "pointer-events-none translate-y-4 scale-95 opacity-0"
        }`}
      >
        {panelContent}
      </div>

      {!open && (
        <div className="fixed bottom-5 right-5 z-30 flex items-center gap-2.5">
          <span className="hidden rounded-lg bg-[#0d2a5c] px-3 py-1.5 text-xs font-bold text-white shadow-lg sm:inline-block">
            Ask RIVA Assistant
          </span>
          <button
            type="button"
            onClick={() => onOpenChange(true)}
            aria-label="Open RIVA Assistant"
            className="relative flex h-14 w-14 items-center justify-center rounded-full border border-slate-200 bg-white p-1.5 shadow-xl transition hover:-translate-y-0.5"
          >
            <img src="/rasa-assistant.png" alt="RIVA" className="h-full w-full object-contain" />
            <span className="absolute right-0.5 top-0.5 h-3 w-3 rounded-full border-2 border-white bg-emerald-500" />
          </button>
        </div>
      )}
    </>
  );
}
