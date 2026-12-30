/**
 * RIVA Privacy-Safe Client Storage (Final Repair.5 — Features 7 & 8).
 *
 * Lightweight localStorage persistence with NO login required, NO secrets, and NO PII:
 *   - Recent Q&A history (`riva_history_v5`)
 *   - Saved answers (`riva_saved_answers_v5`)
 *   - Bookmarked official PDFs (`riva_saved_pdfs_v5`)
 *   - Local-only feedback reports (`riva_feedback_v5`) — clearly labelled as local-only
 *     because no remote feedback database backend is configured.
 */

export const APP_VERSION = "Final Repair.6 (4.6.0)";

export const FEEDBACK_CATEGORIES = [
  "Incorrect information",
  "Incomplete answer",
  "Wrong document",
  "Irrelevant links",
  "Formatting problem",
  "Context misunderstanding",
  "Missing official information",
  "Other",
] as const;

export type FeedbackCategory = (typeof FEEDBACK_CATEGORIES)[number];

export type StoredSourceMeta = {
  id?: string | undefined;
  title?: string | undefined;
  regulation?: string | undefined;
  department?: string | undefined;
  subjectCode?: string | undefined;
  documentType?: string | undefined;
  verificationStatus?: string | undefined;
  pdfUrl?: string | undefined;
  sourcePage?: string | undefined;
};

export type HistoryEntry = {
  id: string;
  question: string;
  answerPreview: string;
  status?: string | undefined;
  timestamp: string;
  source?: StoredSourceMeta | undefined;
  pdfUrl?: string | undefined;
  sourceUrl?: string | undefined;
};

export type SavedAnswerEntry = {
  id: string;
  answerId: string;
  question: string;
  answer: string;
  timestamp: string;
  source?: StoredSourceMeta | undefined;
  pdfUrl?: string | undefined;
  sourceUrl?: string | undefined;
};

export type BookmarkedPdfEntry = {
  id: string;
  title: string;
  pdfUrl: string;
  sourcePage?: string | undefined;
  regulation?: string | undefined;
  department?: string | undefined;
  subjectCode?: string | undefined;
  documentType?: string | undefined;
  verificationStatus?: string | undefined;
  savedAt: string;
};

export type FeedbackReport = {
  id: string;
  answerId: string;
  question: string;
  responseSnapshot?: string | undefined;
  category: FeedbackCategory;
  note?: string | undefined;
  timestamp: string;
  appVersion?: string | undefined;
  persistenceMode: "local_only";
  sourceMeta?:
    | {
        sourceId?: string | undefined;
        regulation?: string | undefined;
        department?: string | undefined;
        subjectCode?: string | undefined;
        documentType?: string | undefined;
        pdfUrl?: string | undefined;
        sourcePage?: string | undefined;
      }
    | undefined;
};

const KEYS = {
  history: "riva_history_v5",
  savedAnswers: "riva_saved_answers_v5",
  savedPdfs: "riva_saved_pdfs_v5",
  feedback: "riva_feedback_v5",
} as const;

const LIMITS = {
  history: 50,
  savedAnswers: 100,
  savedPdfs: 100,
  feedback: 100,
} as const;

function safeHttp(raw: string | undefined): string | undefined {
  if (!raw) return undefined;
  try {
    const u = new URL(raw);
    return u.protocol === "https:" || u.protocol === "http:" ? u.toString() : undefined;
  } catch {
    return undefined;
  }
}

function readList<T>(key: string): T[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as T[]) : [];
  } catch {
    return [];
  }
}

function writeList<T>(key: string, items: T[]): boolean {
  if (typeof window === "undefined") return false;
  try {
    window.localStorage.setItem(key, JSON.stringify(items));
    return true;
  } catch {
    return false;
  }
}

export function loadHistory(): HistoryEntry[] {
  return readList<HistoryEntry>(KEYS.history);
}

export function recordHistoryEntry(
  entry: Omit<HistoryEntry, "timestamp"> & { timestamp?: string },
): HistoryEntry[] {
  const prev = loadHistory().filter((item) => item.id !== entry.id);
  const next: HistoryEntry[] = [
    {
      ...entry,
      question: entry.question.slice(0, 600),
      answerPreview: entry.answerPreview.slice(0, 1200),
      pdfUrl: safeHttp(entry.pdfUrl),
      sourceUrl: safeHttp(entry.sourceUrl),
      timestamp: entry.timestamp ?? new Date().toISOString(),
    },
    ...prev,
  ].slice(0, LIMITS.history);
  writeList(KEYS.history, next);
  return next;
}

export function removeHistoryEntry(id: string): HistoryEntry[] {
  const next = loadHistory().filter((item) => item.id !== id);
  writeList(KEYS.history, next);
  return next;
}

export function clearHistory(): HistoryEntry[] {
  writeList(KEYS.history, []);
  return [];
}

export function loadSavedAnswers(): SavedAnswerEntry[] {
  return readList<SavedAnswerEntry>(KEYS.savedAnswers);
}

export function toggleSavedAnswer(item: Omit<SavedAnswerEntry, "id" | "timestamp">): {
  items: SavedAnswerEntry[];
  saved: boolean;
} {
  const prev = loadSavedAnswers();
  const exists = prev.find((x) => x.answerId === item.answerId);
  if (exists) {
    const next = prev.filter((x) => x.answerId !== item.answerId);
    writeList(KEYS.savedAnswers, next);
    return { items: next, saved: false };
  }
  const next: SavedAnswerEntry[] = [
    {
      ...item,
      id: `sa-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      question: item.question.slice(0, 600),
      answer: item.answer.slice(0, 8000),
      pdfUrl: safeHttp(item.pdfUrl),
      sourceUrl: safeHttp(item.sourceUrl),
      timestamp: new Date().toISOString(),
    },
    ...prev,
  ].slice(0, LIMITS.savedAnswers);
  writeList(KEYS.savedAnswers, next);
  return { items: next, saved: true };
}

export function removeSavedAnswer(id: string): SavedAnswerEntry[] {
  const next = loadSavedAnswers().filter((x) => x.id !== id);
  writeList(KEYS.savedAnswers, next);
  return next;
}

export function clearSavedAnswers(): SavedAnswerEntry[] {
  writeList(KEYS.savedAnswers, []);
  return [];
}

export function loadBookmarkedPdfs(): BookmarkedPdfEntry[] {
  return readList<BookmarkedPdfEntry>(KEYS.savedPdfs);
}

export function toggleBookmarkedPdf(item: Omit<BookmarkedPdfEntry, "id" | "savedAt">): {
  items: BookmarkedPdfEntry[];
  bookmarked: boolean;
} {
  const cleanUrl = safeHttp(item.pdfUrl);
  if (!cleanUrl) return { items: loadBookmarkedPdfs(), bookmarked: false };
  const prev = loadBookmarkedPdfs();
  const exists = prev.find((x) => x.pdfUrl === cleanUrl);
  if (exists) {
    const next = prev.filter((x) => x.pdfUrl !== cleanUrl);
    writeList(KEYS.savedPdfs, next);
    return { items: next, bookmarked: false };
  }
  const next: BookmarkedPdfEntry[] = [
    {
      ...item,
      id: `pdf-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      pdfUrl: cleanUrl,
      sourcePage: safeHttp(item.sourcePage),
      savedAt: new Date().toISOString(),
    },
    ...prev,
  ].slice(0, LIMITS.savedPdfs);
  writeList(KEYS.savedPdfs, next);
  return { items: next, bookmarked: true };
}

export function removeBookmarkedPdf(id: string): BookmarkedPdfEntry[] {
  const next = loadBookmarkedPdfs().filter((x) => x.id !== id);
  writeList(KEYS.savedPdfs, next);
  return next;
}

export function clearBookmarkedPdfs(): BookmarkedPdfEntry[] {
  writeList(KEYS.savedPdfs, []);
  return [];
}

export function loadFeedbackReports(): FeedbackReport[] {
  return readList<FeedbackReport>(KEYS.feedback);
}

export function addFeedbackReport(input: {
  answerId: string;
  question: string;
  responseText?: string | undefined;
  category: FeedbackCategory;
  note?: string | undefined;
  source?: StoredSourceMeta | undefined;
}): { items: FeedbackReport[]; report: FeedbackReport } {
  const cleanNote = input.note?.trim().slice(0, 500);
  const cleanResponse = input.responseText?.trim().slice(0, 2000);
  const report: FeedbackReport = {
    id: `fb-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    answerId: input.answerId,
    question: input.question.slice(0, 600),
    ...(cleanResponse ? { responseSnapshot: cleanResponse } : {}),
    category: input.category,
    ...(cleanNote ? { note: cleanNote } : {}),
    timestamp: new Date().toISOString(),
    appVersion: APP_VERSION,
    persistenceMode: "local_only",
    ...(input.source
      ? {
          sourceMeta: {
            sourceId: input.source.id,
            regulation: input.source.regulation,
            department: input.source.department,
            subjectCode: input.source.subjectCode,
            documentType: input.source.documentType,
            pdfUrl: safeHttp(input.source.pdfUrl),
            sourcePage: safeHttp(input.source.sourcePage),
          },
        }
      : {}),
  };
  const next = [report, ...loadFeedbackReports()].slice(0, LIMITS.feedback);
  writeList(KEYS.feedback, next);
  return { items: next, report };
}

export function removeFeedbackReport(id: string): FeedbackReport[] {
  const next = loadFeedbackReports().filter((x) => x.id !== id);
  writeList(KEYS.feedback, next);
  return next;
}

export function clearFeedbackReports(): FeedbackReport[] {
  writeList(KEYS.feedback, []);
  return [];
}

export function exportFeedbackReportsJson(reports: FeedbackReport[]): string {
  const byCategory: Record<string, number> = {};
  for (const r of reports) {
    byCategory[r.category] = (byCategory[r.category] ?? 0) + 1;
  }
  return JSON.stringify(
    {
      schemaVersion: "2.0.0",
      application: "RIVA — RVRJC Intelligent Virtual Assistant",
      appVersion: APP_VERSION,
      persistenceMode: "local_only",
      exportedAt: new Date().toISOString(),
      totalReports: reports.length,
      byCategory,
      reports,
    },
    null,
    2,
  );
}
