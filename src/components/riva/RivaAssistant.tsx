import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  AlertTriangle,
  Bookmark,
  Bot,
  Calendar,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  ExternalLink,
  FileText,
  Flag,
  History,
  RotateCcw,
  Send,
  ShieldCheck,
  Sparkles,
  Table2,
  Trash2,
  X,
} from "lucide-react";
import { FeedbackDialog } from "@/components/riva/FeedbackDialog";
import {
  clearBookmarkedPdfs,
  clearFeedbackReports,
  clearHistory,
  clearSavedAnswers,
  exportFeedbackReportsJson,
  loadBookmarkedPdfs,
  loadFeedbackReports,
  loadHistory,
  loadSavedAnswers,
  recordHistoryEntry,
  removeBookmarkedPdf,
  removeFeedbackReport,
  removeHistoryEntry,
  removeSavedAnswer,
  toggleSavedAnswer,
  type BookmarkedPdfEntry,
  type FeedbackReport,
  type HistoryEntry,
  type SavedAnswerEntry,
  type StoredSourceMeta,
} from "@/lib/riva-client-storage";
import type { PreviewMeta } from "@/components/riva/DocumentPreviewModal";

const STORAGE_KEY = "riva_chat_v44";
const LANG_STORAGE_KEY = "riva_lang_pref_v1";

type LanguagePrefOption = "auto" | "en" | "te" | "tenglish";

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

export type AssistantProvenance = {
  sourceId: string;
  dataset: string;
  title: string;
  verificationStatus: string;
  clauseRef?: string | undefined;
  pageRef?: string | undefined;
  pdfUrl?: string | undefined;
  sourcePage?: string | undefined;
  publicationDate?: string | undefined;
  academicYear?: string | undefined;
  lastVerifiedDate?: string | undefined;
  documentVersion?: string | undefined;
};

export type AssistantFreshness = {
  kbVersion?: string | undefined;
  datasetVerifiedDate?: string | undefined;
  publicationDate?: string | undefined;
  academicYear?: string | undefined;
  regulation?: string | undefined;
};

export type AssistantConflict = {
  kind: string;
  description: string;
  affectedSources: string[];
  resolutionPolicy: string;
};

export type AssistantAiMeta = {
  usedAi: boolean;
  provider: string;
  model?: string | undefined;
  queryClass?:
    | "GREETING"
    | "CAPABILITY"
    | "THANKS"
    | "GOODBYE"
    | "GENERAL_CONVERSATION"
    | "INSTITUTIONAL"
    | "GENERAL"
    | "MIXED"
    | "CLARIFICATION_REQUIRED"
    | undefined;
  latencyMs?: number | undefined;
  errorCode?: string | undefined;
  fallbackReason?: string | undefined;
};

export type ChatMessage = {
  id: string;
  role: "user" | "assistant";
  text: string;
  questionText?: string | undefined;
  status?: string | undefined;
  reason?: string | undefined;
  sourceLabel?: string | undefined;
  sourceUrl?: string | undefined;
  pdfUrl?: string | undefined;
  source?: AssistantSource | undefined;
  notices?: AssistantNotice[] | undefined;
  comparedDocs?: AssistantComparedDoc[] | undefined;
  alternatives?:
    | Array<{
        id: string;
        title: string;
        reg: string;
        dept: string;
        code: string;
        type: string;
        url: string;
        note: string;
      }>
    | undefined;
  assumptions?: string[] | undefined;
  provenance?: AssistantProvenance[] | undefined;
  conflicts?: AssistantConflict[] | undefined;
  followUpSuggestions?: string[] | undefined;
  followUpItems?: Array<{ label: string; prompt: string }> | undefined;
  suppressLinks?: boolean | undefined;
  freshness?: AssistantFreshness | undefined;
  aiMeta?: AssistantAiMeta | undefined;
  error?: boolean | undefined;
};

type MessageBlock =
  | { kind: "text"; content: string }
  | { kind: "table"; headers: string[]; rows: string[][] }
  | { kind: "code"; language: string; content: string };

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
  onPreviewUrl?: (title: string, url: string, meta?: PreviewMeta) => void;
  inline?: boolean;
};

function safeHttpUrl(raw: string | undefined): string | null {
  if (!raw) return null;
  try {
    const parsed = new URL(raw);
    return parsed.protocol === "https:" || parsed.protocol === "http:" ? parsed.toString() : null;
  } catch {
    return null;
  }
}

/**
 * Parses Markdown into atomic text paragraph blocks and intact table blocks.
 * Never splits inside a table (`| ... |`) block so collapsing is always block-safe.
 */
function parseMessageBlocks(text: string): MessageBlock[] {
  const lines = text.split("\n");
  const blocks: MessageBlock[] = [];
  let i = 0;
  let textBuf: string[] = [];

  const flushText = () => {
    const joined = textBuf.join("\n").trim();
    textBuf = [];
    if (!joined) return;
    // Split multi-paragraph text blocks on blank lines for clean block-level collapsing
    const paragraphs = joined.split(/\n{2,}/);
    for (const p of paragraphs) {
      const trimmed = p.trim();
      if (trimmed) {
        blocks.push({ kind: "text", content: trimmed });
      }
    }
  };

  while (i < lines.length) {
    const line = lines[i] ?? "";
    const fenceMatch = line.trim().match(/^```([a-zA-Z0-9_+#.-]*)\s*$/);
    if (fenceMatch) {
      flushText();
      const language = (fenceMatch[1] ?? "").toLowerCase() || "code";
      i += 1;
      const codeLines: string[] = [];
      while (i < lines.length && !/^```\s*$/.test((lines[i] ?? "").trim())) {
        codeLines.push(lines[i] ?? "");
        i += 1;
      }
      if (i < lines.length) i += 1; // skip closing fence
      blocks.push({ kind: "code", language, content: codeLines.join("\n") });
      continue;
    }
    const next = lines[i + 1] ?? "";
    if (
      line.trim().startsWith("|") &&
      line.trim().endsWith("|") &&
      /^\|[\s\-:|]+\|$/.test(next.trim())
    ) {
      flushText();
      const splitRow = (r: string) =>
        r
          .trim()
          .slice(1, -1)
          .split("|")
          .map((cell) => cell.trim());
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
  return blocks;
}

function tablesToCsv(blocks: MessageBlock[]): string {
  const escapeCsv = (val: string) => {
    if (/[",\n]/.test(val)) {
      return `"${val.replace(/"/g, '""')}"`;
    }
    return val;
  };
  const tableBlocks = blocks.filter(
    (b): b is Extract<MessageBlock, { kind: "table" }> => b.kind === "table",
  );
  return tableBlocks
    .map((tbl) => {
      const lines = [tbl.headers.map(escapeCsv).join(",")];
      for (const row of tbl.rows) {
        lines.push(row.map(escapeCsv).join(","));
      }
      return lines.join("\n");
    })
    .join("\n\n");
}

const INLINE_LINK_RE =
  /(\[[^\]\n]+\]\(https?:\/\/[^\s)]+\)|https?:\/\/[^\s<>()[\]"']+|[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})/g;

function renderTextWithLinks(text: string, keyPrefix: string) {
  const out: ReactNode[] = [];
  let lastIndex = 0;
  let matchIdx = 0;
  for (const m of text.matchAll(INLINE_LINK_RE)) {
    const start = m.index ?? 0;
    const raw = m[0];
    if (start > lastIndex) {
      out.push(<span key={`${keyPrefix}-t-${matchIdx}`}>{text.slice(lastIndex, start)}</span>);
    }
    const mdMatch = raw.match(/^\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)$/);
    if (mdMatch?.[1] && mdMatch[2]) {
      const safe = safeHttpUrl(mdMatch[2]);
      if (safe) {
        out.push(
          <a
            key={`${keyPrefix}-ml-${matchIdx}`}
            href={safe}
            target="_blank"
            rel="noopener noreferrer"
            className="font-medium text-[#0d5bd8] underline underline-offset-2 hover:text-[#083e99] break-words"
          >
            {mdMatch[1]}
          </a>,
        );
      } else {
        out.push(<span key={`${keyPrefix}-mu-${matchIdx}`}>{raw}</span>);
      }
    } else if (/^https?:\/\//i.test(raw)) {
      const trimmed = raw.replace(/[.,;:!?·]+$/, "");
      const trailing = raw.slice(trimmed.length);
      const safe = safeHttpUrl(trimmed);
      if (safe) {
        out.push(
          <a
            key={`${keyPrefix}-u-${matchIdx}`}
            href={safe}
            target="_blank"
            rel="noopener noreferrer"
            className="font-medium text-[#0d5bd8] underline underline-offset-2 hover:text-[#083e99] [overflow-wrap:anywhere]"
          >
            {trimmed}
          </a>,
        );
        if (trailing) {
          out.push(<span key={`${keyPrefix}-ut-${matchIdx}`}>{trailing}</span>);
        }
      } else {
        out.push(<span key={`${keyPrefix}-uf-${matchIdx}`}>{raw}</span>);
      }
    } else {
      out.push(
        <a
          key={`${keyPrefix}-em-${matchIdx}`}
          href={`mailto:${raw}`}
          className="font-medium text-[#0d5bd8] underline underline-offset-2 hover:text-[#083e99] [overflow-wrap:anywhere]"
        >
          {raw}
        </a>,
      );
    }
    lastIndex = start + raw.length;
    matchIdx += 1;
  }
  if (lastIndex < text.length) {
    out.push(<span key={`${keyPrefix}-end`}>{text.slice(lastIndex)}</span>);
  }
  return out.length > 0 ? out : text;
}

function renderInlineBold(text: string, keyPrefix: string) {
  const parts = text.split(
    /(\*\*[^*\n]+\*\*|`[^`\n]+`|\[[^\]\n]+\]\(https?:\/\/[^\s)]+\)|(?<![\w*])\*[^\s*](?:[^*\n]*?[^\s*])?\*(?![\w*]))/g,
  );
  return parts.map((part, idx) => {
    if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
      return (
        <strong key={`${keyPrefix}-b-${idx}`} className="font-bold text-[#0d2a5c]">
          {renderTextWithLinks(part.slice(2, -2), `${keyPrefix}-bl-${idx}`)}
        </strong>
      );
    }
    if (part.startsWith("`") && part.endsWith("`") && part.length > 2) {
      return (
        <code
          key={`${keyPrefix}-c-${idx}`}
          className="rounded bg-slate-200/80 px-1 py-0.5 font-mono text-[11.5px] text-[#0d2a5c]"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    if (/^\[[^\]\n]+\]\(https?:\/\/[^\s)]+\)$/.test(part)) {
      return (
        <span key={`${keyPrefix}-md-${idx}`}>
          {renderTextWithLinks(part, `${keyPrefix}-mdl-${idx}`)}
        </span>
      );
    }
    if (
      part.startsWith("*") &&
      part.endsWith("*") &&
      !part.startsWith("**") &&
      part.length > 2 &&
      part[1] !== " " &&
      part[part.length - 2] !== " "
    ) {
      return (
        <em key={`${keyPrefix}-i-${idx}`} className="italic">
          {renderTextWithLinks(part.slice(1, -1), `${keyPrefix}-il-${idx}`)}
        </em>
      );
    }
    return (
      <span key={`${keyPrefix}-s-${idx}`}>
        {renderTextWithLinks(part, `${keyPrefix}-sl-${idx}`)}
      </span>
    );
  });
}

function CodeBlock({ language, content }: { language: string; content: string }) {
  const [copied, setCopied] = useState(false);
  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(content);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      setCopied(false);
    }
  };
  return (
    <div className="my-2 max-w-full overflow-hidden rounded-lg border border-slate-700 bg-slate-900 text-slate-100">
      <div className="flex items-center justify-between border-b border-slate-700 bg-slate-800 px-2.5 py-1 text-[10.5px]">
        <span className="font-mono font-semibold uppercase tracking-wide text-slate-300">
          {language}
        </span>
        <button
          type="button"
          onClick={() => void handleCopy()}
          className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 font-semibold text-slate-200 transition hover:bg-slate-700"
        >
          {copied ? (
            <>
              <Check className="h-3 w-3 text-emerald-400" /> Copied
            </>
          ) : (
            <>
              <Copy className="h-3 w-3" /> Copy
            </>
          )}
        </button>
      </div>
      <pre className="overflow-x-auto p-2.5 font-mono text-[11.5px] leading-relaxed whitespace-pre">
        <code>{content}</code>
      </pre>
    </div>
  );
}

const ACADEMIC_SUBJECT_HEADING_RE = /^[A-Z]{2,5}(?:\/[A-Z0-9]+)?\d{2,3}[A-Z]?\s+[—–-]\s+\S/;

function extractReliablePageNumber(m: ChatMessage): number | undefined {
  for (const prov of m.provenance ?? []) {
    if (!prov.pageRef) continue;
    const match = prov.pageRef.match(/\b(?:page|p\.?)\s*(\d{1,4})\b/i);
    if (match?.[1]) {
      const n = Number.parseInt(match[1], 10);
      if (Number.isInteger(n) && n >= 1 && n <= 2000) return n;
    }
  }
  return undefined;
}

/**
 * Cleans redundant document identity / verification / booklet boilerplate out of normal
 * academic answer display & clipboard copy, placing a single compact top identification
 * line (e.g. `R24 · Sem 3 · CS211`) above a clean subject heading.
 * Pure presentation transform — never alters underlying retrieval/context state.
 */
function formatAcademicAnswerForDisplay(m: ChatMessage): {
  idLine: string;
  bodyText: string;
  isAcademicDoc: boolean;
} {
  const raw = String(m.text ?? "").trim();
  const isPureAi = Boolean(m.aiMeta?.usedAi && m.aiMeta.queryClass === "GENERAL");
  const isDiagnosticDocQuery =
    /^(?:.*?\n)*(?:Official Document Used:|Original Official PDF:)/m.test(raw);
  const isSmallTalkOrReset =
    m.reason === "small_talk" ||
    m.reason === "conversation_reset" ||
    m.reason === "prompt_injection_blocked";

  if (isPureAi || isDiagnosticDocQuery || isSmallTalkOrReset || !m.source) {
    return { idLine: "", bodyText: raw, isAcademicDoc: false };
  }

  const lines = raw.split("\n");
  let semFromIdent = "";
  const keptLines: string[] = [];

  for (const ln of lines) {
    const t = ln.trim();
    if (/^Identifiers:\s*/i.test(t)) {
      const sm = t.match(/\bSemester\s+([1-8])\b/i);
      if (sm?.[1]) semFromIdent = sm[1];
      continue;
    }
    if (/^Verification:\s*/i.test(t)) continue;
    if (/^Source Booklet:\s*/i.test(t)) continue;
    keptLines.push(ln);
  }

  // Normalize subject heading on the first non-empty line (remove leading icon, `Syllabus`, and trailing `(R24, CSE, Semester 3)`).
  const firstIdx = keptLines.findIndex((l) => l.trim().length > 0);
  if (firstIdx >= 0) {
    let head = (keptLines[firstIdx] ?? "").trim().replace(/^(?:📄|📘)\s*/, "");
    const parenSem = head.match(/\(\s*R\d{2}[^)]*Semester\s+([1-8])[^)]*\)\s*$/i);
    if (parenSem?.[1] && !semFromIdent) semFromIdent = parenSem[1];
    head = head
      .replace(/\s*\(\s*R\d{2}[^)]*\)\s*$/i, "")
      .replace(/\s+\(in\s+[^)]+\)\s*$/i, "")
      .replace(/\s+(?:Lab\s+)?Syllabus$/i, "")
      .replace(/^([A-Z]{2,5}(?:\/[A-Z0-9]+)?\d{2,3}[A-Z]?)\s+-\s+/, "$1 — ")
      .trim();
    keptLines[firstIdx] = head;
  }

  const bodyText = keptLines
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  const semFromTitle = m.source.title?.match(/\bSemester\s+([1-8])\b/i)?.[1] || "";
  const sem = semFromIdent || semFromTitle;
  const reg = m.source.regulation?.trim() || "";
  const code = m.source.subjectCode?.trim() || "";
  const dept = m.source.department?.trim() || "";
  const docType = m.source.documentType?.trim() || "";

  let idParts: string[];
  if (code) {
    idParts = [reg, sem ? `Sem ${sem}` : "", code];
  } else if (docType && /regulation/i.test(docType)) {
    idParts = [reg, dept && dept !== "INSTITUTIONAL" ? dept : "", docType];
  } else {
    idParts = [reg, sem ? `Sem ${sem}` : "", dept && dept !== "INSTITUTIONAL" ? dept : ""];
  }
  const idLine = idParts.filter(Boolean).join(" · ");

  return {
    idLine,
    bodyText,
    isAcademicDoc: Boolean(
      idLine || ACADEMIC_SUBJECT_HEADING_RE.test(bodyText.split("\n")[0] ?? ""),
    ),
  };
}

function renderFormattedTextBlock(
  content: string,
  keyPrefix: string,
  isFirstAcademicBlock = false,
) {
  const lines = content.split("\n");
  const hasRichStructure = lines.some(
    (l) =>
      /\*\*[^*]+\*\*/.test(l) ||
      /(?<![\w*])\*[^\s*](?:[^*\n]*?[^\s*])?\*(?![\w*])/.test(l) ||
      /`[^`]+`/.test(l) ||
      /^#{1,4}\s+/.test(l.trim()) ||
      /^---+$/.test(l.trim()) ||
      /^\d+\.\s+/.test(l.trim()) ||
      /^\d+\.\d+\s+/.test(l.trim()) ||
      /^UNIT\s+(?:I|II|III|IV|V|VI)(?:\s|$|—|–|-)/i.test(l.trim()) ||
      /^\s{2,}[-•]\s+/.test(l) ||
      /^[-•*]\s+/.test(l.trim()) ||
      /\[[^\]\n]+\]\(https?:\/\/[^\s)]+\)/.test(l) ||
      /https?:\/\/[^\s<>()[\]"']+/.test(l) ||
      /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/.test(l) ||
      (isFirstAcademicBlock && ACADEMIC_SUBJECT_HEADING_RE.test(l.trim())) ||
      /^📄\s*[A-Z]{2,5}(?:\/[A-Z0-9]+)?\d{2,3}[A-Z]?\s*[-—–]\s+/.test(l.trim()),
  );
  if (!hasRichStructure) {
    return renderTextWithLinks(content, keyPrefix);
  }
  return (
    <div className="space-y-0.5 whitespace-normal">
      {lines.map((line, li) => {
        const trimmed = line.trim();
        if (!trimmed) return <div key={`${keyPrefix}-sp-${li}`} className="h-1.5" />;
        // Level 1 — Main Subject Heading (neutral, prominent, NO dark-red heading; also handles localized replies)
        const docPrefixMatch = trimmed.match(/^📄\s*([A-Z]{2,5}(?:\/[A-Z0-9]+)?\d{2,3}[A-Z]?\s*[-—–]\s+.+)$/);
        if (
          (isFirstAcademicBlock && li === 0 && ACADEMIC_SUBJECT_HEADING_RE.test(trimmed)) ||
          Boolean(docPrefixMatch?.[1])
        ) {
          const cleanHead = (docPrefixMatch?.[1] ?? trimmed)
            .replace(/\s*\(\s*R\d{2}[^)]*\)\s*$/i, "")
            .replace(/\s+(?:Lab\s+)?Syllabus$/i, "")
            .replace(/^([A-Z]{2,5}(?:\/[A-Z0-9]+)?\d{2,3}[A-Z]?)\s+-\s+/, "$1 — ")
            .trim();
          return (
            <div
              key={`${keyPrefix}-subj-${li}`}
              data-riva-subject-heading="true"
              className="mb-1.5 mt-1 border-b border-slate-200/80 pb-1 text-[17px] font-bold leading-snug tracking-tight text-slate-900"
            >
              {cleanHead}
            </div>
          );
        }
        if (/^---+$/.test(trimmed)) {
          return <hr key={`${keyPrefix}-hr-${li}`} className="my-2 border-slate-300" />;
        }
        if (/^#{1,4}\s+/.test(trimmed)) {
          const heading = trimmed.replace(/^#{1,4}\s+/, "").trim();
          return (
            <div
              key={`${keyPrefix}-mdh-${li}`}
              className="pt-1.5 pb-0.5 text-[14px] font-semibold text-slate-900"
            >
              {renderInlineBold(heading, `${keyPrefix}-mdhi-${li}`)}
            </div>
          );
        }
        // Level 2 — Unit Headings (standalone `UNIT I`, bilingual `UNIT I (యూనిట్ I)`, or `UNIT I — ...`)
        if (/^UNIT\s+(?:I|II|III|IV|V|VI)(?:\s*\(యూనిట్\s+(?:I|II|III|IV|V|VI)\)|\s*[—–-]\s+.+)?$/i.test(trimmed)) {
          return (
            <div
              key={`${keyPrefix}-u-${li}`}
              data-riva-unit-heading="true"
              className="mt-3 mb-1 border-l-2 border-[#0d2a5c]/45 pl-2 text-[14px] font-semibold leading-snug text-slate-900"
            >
              {trimmed}
            </div>
          );
        }
        // Level 3 — Dotted topic headings (e.g. `1.1 Introduction to Algorithms`)
        if (/^\d+\.\d+\s+/.test(trimmed) && trimmed.length <= 120) {
          return (
            <div
              key={`${keyPrefix}-sub-${li}`}
              data-riva-topic-heading="true"
              className="pt-1.5 pb-0.5 text-[13px] font-medium leading-snug text-slate-800"
            >
              {renderInlineBold(trimmed, `${keyPrefix}-subi-${li}`)}
            </div>
          );
        }
        if (/^\s{2,}[-•]\s+/.test(line)) {
          const item = line.replace(/^\s{2,}[-•]\s+/, "").trim();
          return (
            <div
              key={`${keyPrefix}-n-${li}`}
              className="flex items-start gap-2 pl-7 py-[1.5px] text-[12.5px] leading-[1.6] text-slate-700"
            >
              <span className="mt-[8px] h-1.5 w-1.5 shrink-0 rounded-full border border-slate-400" />
              <span>{renderInlineBold(item, `${keyPrefix}-ni-${li}`)}</span>
            </div>
          );
        }
        if (/^[-•*]\s+/.test(trimmed)) {
          const item = trimmed.replace(/^[-•*]\s+/, "").trim();
          return (
            <div
              key={`${keyPrefix}-l-${li}`}
              className="flex items-start gap-2 pl-3.5 py-[1.5px] text-[13px] leading-[1.6] text-slate-700"
            >
              <span className="mt-[8.5px] h-1.5 w-1.5 shrink-0 rounded-full bg-slate-500" />
              <span>{renderInlineBold(item, `${keyPrefix}-li-${li}`)}</span>
            </div>
          );
        }
        const numMatch = trimmed.match(/^(\d+)\.\s+(.*)$/);
        if (numMatch) {
          return (
            <div
              key={`${keyPrefix}-num-${li}`}
              className="flex items-start gap-1.5 pl-2 text-[13px] leading-[1.6] text-slate-700"
            >
              <span className="shrink-0 font-semibold text-slate-800">{numMatch[1]}.</span>
              <span>{renderInlineBold(numMatch[2] ?? "", `${keyPrefix}-numi-${li}`)}</span>
            </div>
          );
        }
        // Level 3 — Standalone bold topic/subtopic heading
        if (/^\*\*[^*]+\*\*$/.test(trimmed)) {
          const inner = trimmed.slice(2, -2);
          const isTopicHeading = /^\d+(?:\.\d+)?\.?\s+/.test(inner);
          return (
            <div
              key={`${keyPrefix}-h-${li}`}
              data-riva-topic-heading={isTopicHeading ? "true" : undefined}
              className={
                isTopicHeading
                  ? "pt-1.5 pb-0.5 text-[13px] font-medium text-slate-800"
                  : "pt-1.5 pb-0.5 text-[13.5px] font-semibold text-slate-900"
              }
            >
              {inner}
            </div>
          );
        }
        // Level 4 — Normal Body Text
        return (
          <div key={`${keyPrefix}-p-${li}`} className="text-[13px] leading-[1.6] text-slate-700">
            {renderInlineBold(line, `${keyPrefix}-pi-${li}`)}
          </div>
        );
      })}
    </div>
  );
}

function renderBlocks(blocks: MessageBlock[], isAcademicDoc = false) {
  return blocks.map((b, bi) => {
    if (b.kind === "text") {
      return (
        <div key={`t-${bi}`} className={bi > 0 ? "mt-2.5" : ""}>
          {renderFormattedTextBlock(b.content, `t-${bi}`, isAcademicDoc && bi === 0)}
        </div>
      );
    }
    if (b.kind === "code") {
      return <CodeBlock key={`code-${bi}`} language={b.language} content={b.content} />;
    }
    return (
      <div
        key={`tbl-${bi}`}
        className="my-2 max-w-full overflow-x-auto rounded-lg border border-slate-200 bg-white"
      >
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
                    className={`border-t border-slate-100 px-2 py-1.5 align-top ${
                      ci === 0
                        ? "whitespace-nowrap font-semibold text-[#0d2a5c]"
                        : ci >= 2
                          ? "whitespace-nowrap"
                          : ""
                    }`}
                  >
                    {renderInlineBold(cell, `tbl-${bi}-${ri}-${ci}`)}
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

function AssistantMessageBody({
  text,
  expanded,
  onToggleExpand,
  aiMeta,
  idLine,
  isAcademicDoc,
}: {
  text: string;
  expanded: boolean;
  onToggleExpand: () => void;
  aiMeta?: AssistantAiMeta | undefined;
  idLine?: string | undefined;
  isAcademicDoc?: boolean | undefined;
}) {
  const blocks = useMemo(() => parseMessageBlocks(text), [text]);
  const hasCodeBlock = blocks.some((b) => b.kind === "code");
  const isAiGeneralOrMixed =
    Boolean(aiMeta?.usedAi) && (aiMeta?.queryClass === "GENERAL" || aiMeta?.queryClass === "MIXED");
  const isSemesterTwoTable =
    text.includes("Theory Subjects") && text.includes("Laboratories") && blocks.length <= 8;
  // Keep AI educational answers, programming code blocks, and mixed official+AI explanations
  // immediately visible instead of hiding code/commentary behind "Expand full details".
  // Ordinary long institutional answers retain their compact Deployment.7 auto-collapse.
  const isLong =
    !isSemesterTwoTable &&
    (isAiGeneralOrMixed || hasCodeBlock
      ? text.length > 4500 || blocks.length > 24
      : text.length > 850 || blocks.length > 4);

  const { visibleBlocks, hiddenCount } = useMemo(() => {
    if (!isLong || expanded || blocks.length <= 2) {
      return { visibleBlocks: blocks, hiddenCount: 0 };
    }
    const firstCodeIdx = blocks.findIndex((b) => b.kind === "code");
    const minKeepForCode = firstCodeIdx >= 0 ? firstCodeIdx + 1 : 0;
    const budget = isAiGeneralOrMixed || hasCodeBlock ? 3500 : 850;
    const maxBlocks = isAiGeneralOrMixed || hasCodeBlock ? 18 : 3;
    // Keep at least 2 complete atomic blocks (and never hide the first code block), never cutting inside a table/code fence
    let charBudget = 0;
    let keep = 0;
    for (let idx = 0; idx < blocks.length; idx++) {
      const blk = blocks[idx];
      if (!blk) break;
      const blkLen =
        blk.kind === "text" || blk.kind === "code"
          ? blk.content.length
          : blk.headers.join(" ").length + blk.rows.reduce((s, r) => s + r.join(" ").length, 0);
      if (
        keep >= Math.max(2, minKeepForCode) &&
        (keep >= maxBlocks || charBudget + blkLen > budget)
      )
        break;
      charBudget += blkLen;
      keep++;
    }
    const safeKeep = Math.min(blocks.length - 1, Math.max(1, keep));
    return {
      visibleBlocks: blocks.slice(0, safeKeep),
      hiddenCount: blocks.length - safeKeep,
    };
  }, [blocks, isLong, expanded, isAiGeneralOrMixed, hasCodeBlock]);

  return (
    <div>
      {idLine && (
        <div
          data-riva-id-line="true"
          className="mb-1 text-[11px] font-semibold tracking-wide text-slate-500"
        >
          {idLine}
        </div>
      )}
      {renderBlocks(visibleBlocks, Boolean(isAcademicDoc))}
      {isLong && (hiddenCount > 0 || expanded) && (
        <button
          type="button"
          onClick={onToggleExpand}
          className="mt-2 inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-bold text-[#0d2a5c] hover:bg-slate-50"
        >
          {expanded ? (
            <>
              <ChevronUp className="h-3.5 w-3.5" /> Show less
            </>
          ) : (
            <>
              <ChevronDown className="h-3.5 w-3.5" /> Expand full details ({hiddenCount} more{" "}
              {hiddenCount === 1 ? "section" : "sections"})
            </>
          )}
        </button>
      )}
    </div>
  );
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
  const [contextEnvelope, setContextEnvelope] = useState<unknown>(null);
  const [hydrated, setHydrated] = useState(false);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerTab, setDrawerTab] = useState<"recent" | "saved" | "pdfs" | "reports">("recent");
  const [historyItems, setHistoryItems] = useState<HistoryEntry[]>([]);
  const [savedAnswers, setSavedAnswers] = useState<SavedAnswerEntry[]>([]);
  const [bookmarkedPdfs, setBookmarkedPdfs] = useState<BookmarkedPdfEntry[]>([]);
  const [feedbackReports, setFeedbackReports] = useState<FeedbackReport[]>([]);
  const [reportTarget, setReportTarget] = useState<ChatMessage | null>(null);
  const [langPref, setLangPref] = useState<LanguagePrefOption>("auto");
  const bodyRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  // Hydrate conversation + contextEnvelope (sessionStorage) & privacy-safe History/Saved/Bookmarks/Reports (localStorage)
  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      const raw = window.sessionStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as {
          messages?: ChatMessage[];
          contextEnvelope?: unknown;
        };
        if (Array.isArray(parsed.messages)) {
          setMessages(parsed.messages);
        }
        if (parsed.contextEnvelope !== undefined) {
          setContextEnvelope(parsed.contextEnvelope);
        }
      }
    } catch {
      // Ignore corrupt sessionStorage
    }
    try {
      const savedLang = window.localStorage.getItem(LANG_STORAGE_KEY);
      if (
        savedLang === "auto" ||
        savedLang === "en" ||
        savedLang === "te" ||
        savedLang === "tenglish"
      ) {
        setLangPref(savedLang);
      }
    } catch {
      // Ignore storage errors
    }
    setHistoryItems(loadHistory());
    setSavedAnswers(loadSavedAnswers());
    setBookmarkedPdfs(loadBookmarkedPdfs());
    setFeedbackReports(loadFeedbackReports());
    setHydrated(true);
  }, []);

  // Persist messages + contextEnvelope to sessionStorage
  useEffect(() => {
    if (!hydrated || typeof window === "undefined") return;
    try {
      if (messages.length === 0 && contextEnvelope === null) {
        window.sessionStorage.removeItem(STORAGE_KEY);
      } else {
        window.sessionStorage.setItem(
          STORAGE_KEY,
          JSON.stringify({
            messages: messages.slice(-30),
            contextEnvelope,
          }),
        );
      }
    } catch {
      // Ignore quota / privacy mode errors
    }
  }, [messages, contextEnvelope, hydrated]);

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

  function handleNewConversation() {
    setMessages([]);
    setContextEnvelope(null);
    setExpandedIds({});
    setCopiedId(null);
    if (typeof window !== "undefined") {
      try {
        window.sessionStorage.removeItem(STORAGE_KEY);
      } catch {
        // Ignore
      }
    }
    fetch("/api/public/ask", {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ question: "reset conversation", reset: true, history: [] }),
    }).catch(() => {});
  }

  async function copyToClipboard(key: string, payload: string) {
    if (typeof navigator === "undefined" || !navigator.clipboard) return;
    try {
      await navigator.clipboard.writeText(payload);
      setCopiedId(key);
      setTimeout(() => {
        setCopiedId((cur) => (cur === key ? null : cur));
      }, 1800);
    } catch {
      // Ignore clipboard permission failure
    }
  }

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
      const payloadBody: Record<string, unknown> = {
        question: q,
        history: nextHistory,
        ...(langPref !== "auto" ? { language: langPref } : {}),
      };
      if (contextEnvelope !== null && contextEnvelope !== undefined) {
        payloadBody["contextEnvelope"] = contextEnvelope;
      }

      const res = await fetch("/api/public/ask", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payloadBody),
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
        if (data["contextEnvelope"] !== undefined) {
          setContextEnvelope(data["contextEnvelope"]);
        }
        const botMsg: ChatMessage = {
          id: `a-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          role: "assistant",
          questionText: q,
          text: typeof data["answer"] === "string" ? data["answer"] : "No answer returned.",
          ...(typeof data["status"] === "string" ? { status: data["status"] } : {}),
          ...(typeof data["reason"] === "string" ? { reason: data["reason"] } : {}),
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
          ...(Array.isArray(data["provenance"])
            ? { provenance: data["provenance"] as AssistantProvenance[] }
            : {}),
          ...(Array.isArray(data["conflicts"])
            ? { conflicts: data["conflicts"] as AssistantConflict[] }
            : {}),
          ...(Array.isArray(data["followUpSuggestions"])
            ? {
                followUpSuggestions: (data["followUpSuggestions"] as unknown[]).filter(
                  (s): s is string => typeof s === "string" && s.trim().length > 0,
                ),
              }
            : {}),
          ...(Array.isArray(data["followUpItems"])
            ? {
                followUpItems: (data["followUpItems"] as unknown[]).filter(
                  (item): item is { label: string; prompt: string } =>
                    Boolean(
                      item &&
                        typeof item === "object" &&
                        typeof (item as { label?: unknown }).label === "string" &&
                        typeof (item as { prompt?: unknown }).prompt === "string",
                    ),
                ),
              }
            : {}),
          ...(data["suppressLinks"] === true ? { suppressLinks: true } : {}),
          ...(data["freshness"] && typeof data["freshness"] === "object"
            ? { freshness: data["freshness"] as AssistantFreshness }
            : {}),
          ...(data["aiMeta"] && typeof data["aiMeta"] === "object"
            ? { aiMeta: data["aiMeta"] as AssistantAiMeta }
            : {}),
        };
        setMessages((prev) => [...prev, botMsg]);
        if (botMsg.reason !== "conversation_reset" && botMsg.reason !== "small_talk") {
          const srcMeta: StoredSourceMeta | undefined = botMsg.source
            ? {
                id: botMsg.source.id,
                title: botMsg.source.title,
                regulation: botMsg.source.regulation,
                department: botMsg.source.department,
                subjectCode: botMsg.source.subjectCode,
                documentType: botMsg.source.documentType,
                verificationStatus: botMsg.source.verificationStatus,
                pdfUrl: botMsg.source.pdfUrl,
                sourcePage: botMsg.source.sourcePage,
              }
            : undefined;
          setHistoryItems(
            recordHistoryEntry({
              id: botMsg.id,
              question: q,
              answerPreview: botMsg.text,
              status: botMsg.status,
              source: srcMeta,
              pdfUrl: botMsg.pdfUrl,
              sourceUrl: botMsg.sourceUrl,
            }),
          );
        }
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
        </div>
        <div className="ml-auto flex items-center gap-1.5">
          <span className="hidden items-center gap-1.5 text-xs text-white/90 md:flex">
            <span className="h-2 w-2 rounded-full bg-emerald-400 ring-2 ring-emerald-400/30" />
            Online
          </span>
          <button
            type="button"
            onClick={() => setDrawerOpen((v) => !v)}
            title="History, Saved Items & PDFs"
            aria-label="Open history and saved items"
            className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-bold transition ${
              drawerOpen ? "bg-white text-[#0d2a5c]" : "bg-white/10 text-white hover:bg-white/20"
            }`}
          >
            <History className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Saved</span>
            {savedAnswers.length + bookmarkedPdfs.length > 0 && (
              <span
                className={`rounded-full px-1.5 text-[10px] ${
                  drawerOpen ? "bg-[#0d2a5c] text-white" : "bg-emerald-400 text-[#091f45]"
                }`}
              >
                {savedAnswers.length + bookmarkedPdfs.length}
              </span>
            )}
          </button>
          {(messages.length > 0 || contextEnvelope !== null) && (
            <button
              type="button"
              onClick={handleNewConversation}
              title="New conversation"
              className="inline-flex items-center gap-1 rounded-md bg-white/10 px-2 py-1 text-[11px] font-bold text-white transition hover:bg-white/20"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">New</span>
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

      {/* Feature 7 & 8: Privacy-safe Local History, Saved Answers, Bookmarked PDFs & Reports Panel */}
      {drawerOpen && (
        <div className="max-h-[55%] shrink-0 overflow-y-auto border-b border-slate-200 bg-slate-50 px-3 py-2.5 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2">
            <div className="flex flex-wrap gap-1">
              {(
                [
                  ["recent", `Recent (${historyItems.length})`],
                  ["saved", `Saved (${savedAnswers.length})`],
                  ["pdfs", `PDFs (${bookmarkedPdfs.length})`],
                  ["reports", `Reports (${feedbackReports.length})`],
                ] as const
              ).map(([tabKey, label]) => (
                <button
                  key={tabKey}
                  type="button"
                  onClick={() => setDrawerTab(tabKey)}
                  className={`rounded-full px-2.5 py-1 text-[11px] font-bold transition ${
                    drawerTab === tabKey
                      ? "bg-[#0d2a5c] text-white"
                      : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-100"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setDrawerOpen(false)}
              className="rounded-md px-2 py-0.5 text-[11px] font-semibold text-slate-500 hover:bg-slate-200 hover:text-slate-800"
            >
              Close
            </button>
          </div>
          <p className="mb-2 text-[10.5px] text-slate-500">
            Stored locally in this browser only — no login, no server upload, no personal data.
          </p>

          {drawerTab === "recent" && (
            <div className="space-y-1.5">
              {historyItems.length === 0 ? (
                <div className="rounded-lg border border-dashed border-slate-300 bg-white p-3 text-center text-slate-500">
                  No recent questions yet. Ask RIVA anything to build your local history.
                </div>
              ) : (
                <>
                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={() => setHistoryItems(clearHistory())}
                      className="inline-flex items-center gap-1 text-[10.5px] font-semibold text-red-700 hover:underline"
                    >
                      <Trash2 className="h-3 w-3" /> Clear history
                    </button>
                  </div>
                  {historyItems.slice(0, 15).map((h) => (
                    <div
                      key={h.id}
                      className="flex items-start justify-between gap-2 rounded-lg border border-slate-200 bg-white p-2"
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setDrawerOpen(false);
                          void sendQuestion(h.question);
                        }}
                        className="min-w-0 flex-1 text-left"
                      >
                        <div className="truncate font-semibold text-[#0d2a5c]">{h.question}</div>
                        <div className="mt-0.5 line-clamp-1 text-[10.5px] text-slate-500">
                          {h.source?.regulation ? `${h.source.regulation} · ` : ""}
                          {new Date(h.timestamp).toLocaleString()}
                        </div>
                      </button>
                      <button
                        type="button"
                        aria-label="Remove history entry"
                        onClick={() => setHistoryItems(removeHistoryEntry(h.id))}
                        className="shrink-0 rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-700"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </>
              )}
            </div>
          )}

          {drawerTab === "saved" && (
            <div className="space-y-1.5">
              {savedAnswers.length === 0 ? (
                <div className="rounded-lg border border-dashed border-slate-300 bg-white p-3 text-center text-slate-500">
                  No saved answers yet. Click &ldquo;Save&rdquo; below any answer to keep it here.
                </div>
              ) : (
                <>
                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={() => setSavedAnswers(clearSavedAnswers())}
                      className="inline-flex items-center gap-1 text-[10.5px] font-semibold text-red-700 hover:underline"
                    >
                      <Trash2 className="h-3 w-3" /> Clear saved answers
                    </button>
                  </div>
                  {savedAnswers.map((sa) => (
                    <div key={sa.id} className="rounded-lg border border-slate-200 bg-white p-2">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="truncate font-bold text-[#0d2a5c]">{sa.question}</div>
                          <div className="mt-0.5 line-clamp-2 whitespace-pre-wrap text-[11px] text-slate-600">
                            {sa.answer.slice(0, 220)}
                          </div>
                        </div>
                        <div className="flex shrink-0 items-center gap-1">
                          <button
                            type="button"
                            onClick={() => void copyToClipboard(`saved-${sa.id}`, sa.answer)}
                            className="rounded p-1 text-slate-500 hover:bg-slate-100 hover:text-[#0d2a5c]"
                            aria-label="Copy saved answer"
                          >
                            {copiedId === `saved-${sa.id}` ? (
                              <Check className="h-3.5 w-3.5 text-emerald-600" />
                            ) : (
                              <Copy className="h-3.5 w-3.5" />
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => setSavedAnswers(removeSavedAnswer(sa.id))}
                            className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-700"
                            aria-label="Remove saved answer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                      {sa.pdfUrl && (
                        <a
                          href={safeHttpUrl(sa.pdfUrl) ?? "#"}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="mt-1 inline-flex items-center gap-1 text-[10.5px] font-bold text-[#0d2a5c] hover:underline"
                        >
                          <FileText className="h-3 w-3" /> Open Official PDF
                        </a>
                      )}
                    </div>
                  ))}
                </>
              )}
            </div>
          )}

          {drawerTab === "pdfs" && (
            <div className="space-y-1.5">
              {bookmarkedPdfs.length === 0 ? (
                <div className="rounded-lg border border-dashed border-slate-300 bg-white p-3 text-center text-slate-500">
                  No bookmarked PDFs yet. Click &ldquo;Bookmark PDF&rdquo; under any document
                  answer.
                </div>
              ) : (
                <>
                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={() => setBookmarkedPdfs(clearBookmarkedPdfs())}
                      className="inline-flex items-center gap-1 text-[10.5px] font-semibold text-red-700 hover:underline"
                    >
                      <Trash2 className="h-3 w-3" /> Clear bookmarks
                    </button>
                  </div>
                  {bookmarkedPdfs.map((bp) => (
                    <div
                      key={bp.id}
                      className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white p-2"
                    >
                      <div className="min-w-0 flex-1">
                        <a
                          href={safeHttpUrl(bp.pdfUrl) ?? "#"}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="block truncate font-bold text-[#0d2a5c] hover:underline"
                        >
                          {bp.title}
                        </a>
                        <div className="mt-0.5 text-[10.5px] text-slate-500">
                          {[bp.regulation, bp.department, bp.subjectCode, bp.documentType]
                            .filter(Boolean)
                            .join(" · ")}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setBookmarkedPdfs(removeBookmarkedPdf(bp.id))}
                        className="shrink-0 rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-700"
                        aria-label="Remove bookmarked PDF"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </>
              )}
            </div>
          )}

          {drawerTab === "reports" && (
            <div className="space-y-1.5">
              {feedbackReports.length === 0 ? (
                <div className="rounded-lg border border-dashed border-slate-300 bg-white p-3 text-center text-slate-500">
                  No local feedback reports saved yet. Use &ldquo;Report&rdquo; below an answer to
                  flag an issue.
                </div>
              ) : (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        if (typeof window === "undefined") return;
                        const blob = new Blob([exportFeedbackReportsJson(feedbackReports)], {
                          type: "application/json",
                        });
                        const url = URL.createObjectURL(blob);
                        const a = document.createElement("a");
                        a.href = url;
                        a.download = "riva-feedback-reports.json";
                        a.click();
                        URL.revokeObjectURL(url);
                      }}
                      className="inline-flex items-center gap-1 rounded-md border border-[#c9d6ea] bg-white px-2 py-0.5 text-[10.5px] font-bold text-[#0d2a5c] hover:bg-[#e8f0fb]"
                    >
                      <Download className="h-3 w-3" /> Export JSON
                    </button>
                    <button
                      type="button"
                      onClick={() => setFeedbackReports(clearFeedbackReports())}
                      className="inline-flex items-center gap-1 text-[10.5px] font-semibold text-red-700 hover:underline"
                    >
                      <Trash2 className="h-3 w-3" /> Clear reports
                    </button>
                  </div>
                  {feedbackReports.map((fr) => (
                    <div
                      key={fr.id}
                      className="flex items-start justify-between gap-2 rounded-lg border border-slate-200 bg-white p-2"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="font-bold text-amber-900">
                          {fr.category}{" "}
                          <span className="font-normal text-slate-500">(saved locally)</span>
                        </div>
                        <div className="truncate text-[11px] text-slate-700">{fr.question}</div>
                        {fr.note && (
                          <div className="mt-0.5 line-clamp-1 text-[10.5px] text-slate-500">
                            {fr.note}
                          </div>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => setFeedbackReports(removeFeedbackReport(fr.id))}
                        className="shrink-0 rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-700"
                        aria-label="Remove feedback report"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </>
              )}
            </div>
          )}
        </div>
      )}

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
                  . I will ask to clarify rather than substitute R24 for R20, CS215 for CS216, or
                  Theory for Lab.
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
          {messages.map((m, msgIdx) => {
            const isLastMessage = msgIdx === messages.length - 1;
            const displayAcademic =
              m.role === "assistant"
                ? formatAcademicAnswerForDisplay(m)
                : { idLine: "", bodyText: m.text, isAcademicDoc: false };
            const copyContent =
              m.role === "assistant" ? displayAcademic.bodyText || m.text : m.text;
            const parsedBlocks = m.role === "assistant" ? parseMessageBlocks(copyContent) : [];
            const hasTable = parsedBlocks.some((b) => b.kind === "table");
            const isSaved =
              m.role === "assistant" && savedAnswers.some((sa) => sa.answerId === m.id);
            const verifiedPdfUrl = m.role === "assistant" ? safeHttpUrl(m.pdfUrl) : null;
            const previewPage = m.role === "assistant" ? extractReliablePageNumber(m) : undefined;
            const safeSourcePage =
              m.role === "assistant" ? safeHttpUrl(m.source?.sourcePage) : null;
            const visibleConflicts =
              m.conflicts?.filter((cf) => cf.kind !== "combined_vs_standalone_pdf") ?? [];
            const isMetaOnlyNoDocLink =
              Boolean(m.suppressLinks) ||
              m.reason === "subject_credits_matched" ||
              m.reason === "subject_periods_matched" ||
              m.reason === "subject_credits_and_periods_matched" ||
              m.reason === "subject_title_matched" ||
              m.reason === "subject_semester_matched" ||
              m.reason === "subject_branch_matched" ||
              m.reason === "mini_academic_ltp" ||
              m.reason === "mini_academic_ltp_tuple" ||
              m.reason === "small_talk" ||
              m.reason === "conversation_reset" ||
              Boolean(m.reason?.startsWith("general_educational"));
            const showPreviewBtn = Boolean(verifiedPdfUrl && !isMetaOnlyNoDocLink && onPreviewUrl);
            const showSourcePageLink = Boolean(
              !isMetaOnlyNoDocLink && safeSourcePage && safeSourcePage !== verifiedPdfUrl,
            );
            const showStandaloneExternalLink = Boolean(
              !isMetaOnlyNoDocLink &&
              !showPreviewBtn &&
              (verifiedPdfUrl || safeHttpUrl(m.sourceUrl)),
            );
            const questionForMsg =
              m.questionText ??
              (msgIdx > 0 && messages[msgIdx - 1]?.role === "user"
                ? messages[msgIdx - 1]!.text
                : "");
            const sourceMetaForMsg: StoredSourceMeta | undefined = m.source
              ? {
                  id: m.source.id,
                  title: m.source.title,
                  regulation: m.source.regulation,
                  department: m.source.department,
                  subjectCode: m.source.subjectCode,
                  documentType: m.source.documentType,
                  verificationStatus: m.source.verificationStatus,
                  pdfUrl: m.source.pdfUrl,
                  sourcePage: m.source.sourcePage,
                }
              : undefined;

            return (
              <div
                key={m.id}
                className={`flex flex-col ${m.role === "user" ? "items-end" : "items-start"}`}
              >
                <div
                  data-riva-answer-body={m.role === "assistant" ? "true" : undefined}
                  className={`min-w-0 max-w-[92%] whitespace-pre-wrap break-words [overflow-wrap:anywhere] rounded-2xl px-3.5 py-2.5 text-[13px] leading-relaxed ${
                    m.role === "user"
                      ? "rounded-br-sm bg-[#0d2a5c] text-white"
                      : m.error
                        ? "rounded-bl-sm border border-red-200 bg-red-50 text-red-900"
                        : m.status === "clarification_needed" || m.status === "ai_unavailable"
                          ? "rounded-bl-sm border border-amber-200 bg-amber-50 text-slate-900"
                          : "rounded-bl-sm bg-slate-100 text-slate-900"
                  }`}
                >
                  {m.status === "clarification_needed" && (
                    <div className="mb-1 flex select-none items-center gap-1 text-[11px] font-bold text-amber-800">
                      <AlertTriangle className="h-3.5 w-3.5" />
                      Clarification needed (strict academic retrieval)
                    </div>
                  )}
                  {m.status === "ai_unavailable" && (
                    <div className="mb-1 flex select-none items-center gap-1 text-[11px] font-bold text-amber-800">
                      <AlertTriangle className="h-3.5 w-3.5" />
                      AI assistant temporarily unavailable
                    </div>
                  )}

                  {m.role === "assistant" ? (
                    <AssistantMessageBody
                      text={copyContent}
                      idLine={displayAcademic.idLine}
                      isAcademicDoc={displayAcademic.isAcademicDoc}
                      aiMeta={m.aiMeta}
                      expanded={Boolean(expandedIds[m.id])}
                      onToggleExpand={() =>
                        setExpandedIds((prev) => ({ ...prev, [m.id]: !prev[m.id] }))
                      }
                    />
                  ) : (
                    m.text
                  )}

                  {/* Source Conflict Banner (suppresses redundant combined-booklet notices) */}
                  {visibleConflicts.length > 0 && (
                    <div className="mt-2.5 space-y-1 rounded-lg border border-amber-200 bg-amber-50 p-2 text-[11px] text-amber-950">
                      {visibleConflicts.map((cf, ci) => (
                        <div key={`${cf.kind}-${ci}`} className="flex items-start gap-1.5">
                          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-700" />
                          <div>
                            <span className="font-bold">Source Note:</span> {cf.description}
                          </div>
                        </div>
                      ))}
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
                        <div
                          key={n.id}
                          className="flex items-start justify-between gap-2 rounded-lg border border-slate-200 bg-white p-2 text-xs transition hover:border-[#0d2a5c]"
                        >
                          <a
                            href={n.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="min-w-0 flex-1"
                          >
                            <div className="font-semibold text-slate-900 hover:text-[#0d2a5c]">
                              {n.title.slice(0, 120)}
                            </div>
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
                          {onPreviewUrl && safeHttpUrl(n.url) && (
                            <button
                              type="button"
                              onClick={() =>
                                onPreviewUrl(n.title, n.url, {
                                  ...(n.source_page ? { sourcePage: n.source_page } : {}),
                                })
                              }
                              className="inline-flex shrink-0 items-center gap-1 rounded-md bg-[#0d2a5c] px-2 py-1 text-[10.5px] font-bold text-white transition hover:bg-[#091f45]"
                            >
                              <FileText className="h-3 w-3" /> Preview
                            </button>
                          )}
                        </div>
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
                </div>

                {/* Minimal Action Row (OUTSIDE answer bubble; no repeated metadata/KB badges) */}
                {m.role === "assistant" && !m.error && (
                  <div
                    data-riva-answer-meta="true"
                    className="mt-1.5 w-full max-w-[92%] select-none space-y-1.5 px-0.5"
                  >
                    {m.aiMeta?.usedAi && (
                      <div className="flex flex-wrap gap-1 text-[10px] font-bold">
                        <span
                          className={`rounded px-1.5 py-0.5 ${
                            m.aiMeta.queryClass === "MIXED"
                              ? "bg-indigo-50 text-indigo-900 ring-1 ring-indigo-200"
                              : "bg-sky-50 text-sky-900 ring-1 ring-sky-200"
                          }`}
                        >
                          {m.aiMeta.queryClass === "MIXED"
                            ? "Official Record + AI Explanation"
                            : "AI Assistant · Not Official RVRJC Record"}
                        </span>
                        {m.aiMeta.model && (
                          <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-slate-600">
                            {m.aiMeta.model}
                          </span>
                        )}
                      </div>
                    )}

                    <div className="flex flex-wrap items-center gap-1.5">
                      {showPreviewBtn && (
                        <button
                          type="button"
                          onClick={() =>
                            onPreviewUrl!(
                              displayAcademic.idLine ||
                                m.source?.title ||
                                "Official RVRJC Document",
                              verifiedPdfUrl!,
                              {
                                ...(previewPage !== undefined ? { page: previewPage } : {}),
                                ...(safeSourcePage ? { sourcePage: safeSourcePage } : {}),
                              },
                            )
                          }
                          className="inline-flex items-center gap-1 rounded-lg bg-[#0d2a5c] px-2.5 py-1 text-[11px] font-bold text-white transition hover:bg-[#091f45]"
                        >
                          <FileText className="h-3.5 w-3.5" />
                          Preview
                        </button>
                      )}
                      {showStandaloneExternalLink && (
                        <a
                          href={verifiedPdfUrl || safeHttpUrl(m.sourceUrl) || "#"}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 rounded-lg border border-[#c9d6ea] bg-white px-2.5 py-1 text-[11px] font-bold text-[#0d2a5c] transition hover:bg-[#e8f0fb]"
                        >
                          {m.sourceLabel || "Open Official Source"}
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      )}
                      {showSourcePageLink && (
                        <a
                          href={safeSourcePage || "#"}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-semibold text-slate-600 transition hover:border-[#0d2a5c] hover:text-[#0d2a5c]"
                        >
                          Source Page
                        </a>
                      )}
                      <button
                        type="button"
                        onClick={() => void copyToClipboard(`ans-${m.id}`, copyContent)}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-semibold text-slate-600 transition hover:border-[#0d2a5c] hover:text-[#0d2a5c]"
                      >
                        {copiedId === `ans-${m.id}` ? (
                          <>
                            <Check className="h-3 w-3 text-emerald-600" /> Copied
                          </>
                        ) : (
                          <>
                            <Copy className="h-3 w-3" /> Copy Answer
                          </>
                        )}
                      </button>
                      {hasTable && (
                        <button
                          type="button"
                          onClick={() =>
                            void copyToClipboard(`tbl-${m.id}`, tablesToCsv(parsedBlocks))
                          }
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-semibold text-slate-600 transition hover:border-[#0d2a5c] hover:text-[#0d2a5c]"
                        >
                          {copiedId === `tbl-${m.id}` ? (
                            <>
                              <Check className="h-3 w-3 text-emerald-600" /> Copied CSV
                            </>
                          ) : (
                            <>
                              <Table2 className="h-3 w-3" /> Copy Table
                            </>
                          )}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          const res = toggleSavedAnswer({
                            answerId: m.id,
                            question: questionForMsg,
                            answer: copyContent,
                            source: sourceMetaForMsg,
                            pdfUrl: verifiedPdfUrl ?? undefined,
                            sourceUrl: m.sourceUrl,
                          });
                          setSavedAnswers(res.items);
                        }}
                        className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-semibold transition ${
                          isSaved
                            ? "border-emerald-300 bg-emerald-50 text-emerald-800"
                            : "border-slate-200 bg-white text-slate-600 hover:border-[#0d2a5c] hover:text-[#0d2a5c]"
                        }`}
                      >
                        <Bookmark className={`h-3 w-3 ${isSaved ? "fill-emerald-700" : ""}`} />
                        {isSaved ? "Saved" : "Save"}
                      </button>
                      <button
                        type="button"
                        onClick={() => setReportTarget(m)}
                        title="Report an issue with this answer"
                        aria-label="Report issue"
                        className="ml-auto inline-flex items-center justify-center rounded-lg p-1.5 text-slate-400 transition hover:bg-amber-50 hover:text-amber-800"
                      >
                        <Flag className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                )}

                {/* SEPARATE Follow-Up Suggestion Chips (OUTSIDE answer bubble & metadata!) */}
                {m.role === "assistant" &&
                  !m.error &&
                  isLastMessage &&
                  !busy &&
                  ((m.followUpItems && m.followUpItems.length > 0) ||
                    (m.followUpSuggestions && m.followUpSuggestions.length > 0)) && (
                    <div
                      data-riva-suggestions="true"
                      className="mt-1.5 flex w-full max-w-[92%] select-none flex-wrap gap-1.5 px-0.5"
                    >
                      {(m.followUpItems && m.followUpItems.length > 0
                        ? m.followUpItems
                        : (m.followUpSuggestions ?? []).map((s) => ({ label: s, prompt: s }))
                      )
                        .slice(0, 4)
                        .map((item) => (
                          <button
                            key={`${item.prompt}:${item.label}`}
                            type="button"
                            onClick={() => void sendQuestion(item.prompt)}
                            className="rounded-full border border-[#c9d6ea] bg-white px-2.5 py-1 text-[11px] font-bold text-[#0d2a5c] transition hover:bg-[#e8f0fb]"
                          >
                            {item.label}
                          </button>
                        ))}
                    </div>
                  )}
              </div>
            );
          })}

          {busy && (
            <div className="flex items-center gap-1.5 self-start rounded-2xl bg-slate-100 px-4 py-3">
              <span className="h-2 w-2 animate-bounce rounded-full bg-slate-400" />
              <span className="h-2 w-2 animate-bounce rounded-full bg-slate-400 [animation-delay:0.15s]" />
              <span className="h-2 w-2 animate-bounce rounded-full bg-slate-400 [animation-delay:0.3s]" />
            </div>
          )}
        </div>
      </div>

      {/* Three-Option Language Selector (default internal state is "auto") */}
      <div
        className="flex shrink-0 items-center justify-end gap-1.5 border-t border-slate-100 bg-slate-50/80 px-3 py-1.5 text-[11px]"
        role="group"
        aria-label="Response language"
      >
        <div className="grid grid-cols-3 gap-1">
          {(
            [
              ["en", "EN"],
              ["te", "తెలుగు"],
              ["tenglish", "Tenglish"],
            ] as const
          ).map(([val, lbl]) => (
            <button
              key={val}
              type="button"
              data-testid={`lang-btn-${val}`}
              aria-pressed={langPref === val}
              onClick={() => {
                setLangPref(val);
                if (typeof window !== "undefined") {
                  try {
                    window.localStorage.setItem(LANG_STORAGE_KEY, val);
                  } catch {
                    // Ignore
                  }
                }
              }}
              className={`rounded-full px-3 py-0.5 text-center font-bold transition ${
                langPref === val
                  ? "bg-[#0d2a5c] text-white"
                  : "border border-slate-200 bg-white text-slate-700 hover:border-[#0d2a5c] hover:text-[#0d2a5c]"
              }`}
            >
              {lbl}
            </button>
          ))}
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

      {reportTarget && (
        <FeedbackDialog
          answerId={reportTarget.id}
          question={reportTarget.questionText ?? ""}
          responseText={reportTarget.text}
          source={
            reportTarget.source
              ? {
                  id: reportTarget.source.id,
                  title: reportTarget.source.title,
                  regulation: reportTarget.source.regulation,
                  department: reportTarget.source.department,
                  subjectCode: reportTarget.source.subjectCode,
                  documentType: reportTarget.source.documentType,
                  verificationStatus: reportTarget.source.verificationStatus,
                  pdfUrl: reportTarget.source.pdfUrl,
                  sourcePage: reportTarget.source.sourcePage,
                }
              : undefined
          }
          onClose={() => setReportTarget(null)}
          onSaved={(items) => setFeedbackReports(items)}
        />
      )}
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
