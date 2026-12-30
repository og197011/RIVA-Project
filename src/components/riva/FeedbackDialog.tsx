import { useState } from "react";
import { Check, Copy, Download, Flag, X } from "lucide-react";
import {
  FEEDBACK_CATEGORIES,
  addFeedbackReport,
  exportFeedbackReportsJson,
  type FeedbackCategory,
  type FeedbackReport,
  type StoredSourceMeta,
} from "@/lib/riva-client-storage";

type Props = {
  answerId: string;
  question: string;
  responseText?: string | undefined;
  source?: StoredSourceMeta | undefined;
  onClose: () => void;
  onSaved: (items: FeedbackReport[], report: FeedbackReport) => void;
};

export function FeedbackDialog({
  answerId,
  question,
  responseText,
  source,
  onClose,
  onSaved,
}: Props) {
  const [category, setCategory] = useState<FeedbackCategory>("Incorrect information");
  const [note, setNote] = useState("");
  const [submitted, setSubmitted] = useState<FeedbackReport | null>(null);
  const [copied, setCopied] = useState(false);

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const { items, report } = addFeedbackReport({
      answerId,
      question,
      responseText,
      category,
      note,
      source,
    });
    setSubmitted(report);
    onSaved(items, report);
  }

  async function handleCopyJson() {
    if (!submitted || typeof navigator === "undefined" || !navigator.clipboard) return;
    try {
      await navigator.clipboard.writeText(exportFeedbackReportsJson([submitted]));
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard failure
    }
  }

  function handleDownloadJson() {
    if (!submitted || typeof window === "undefined") return;
    const blob = new Blob([exportFeedbackReportsJson([submitted])], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `riva-feedback-${submitted.id}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Report incorrect answer"
      className="fixed inset-0 z-[70] flex items-center justify-center bg-[#091f45]/50 p-3 backdrop-blur-[1px]"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-4 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-amber-100 text-amber-800">
              <Flag className="h-4 w-4" />
            </span>
            <div>
              <h3 className="text-sm font-extrabold text-[#0d2a5c]">Report Incorrect Answer</h3>
              <p className="text-[11px] text-slate-500">
                No personal information or account login is collected.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close report dialog"
            className="rounded-md p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {!submitted ? (
          <form onSubmit={handleSubmit} className="mt-3 space-y-3">
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-2 text-[11.5px] text-slate-700">
              <div className="font-bold text-slate-800">Question</div>
              <div className="mt-0.5 line-clamp-2 break-words">
                {question || "(Question unavailable)"}
              </div>
              {source && (source.regulation || source.subjectCode || source.id) && (
                <div className="mt-1 text-[10.5px] text-slate-500">
                  Source:{" "}
                  {[source.regulation, source.department, source.subjectCode, source.id]
                    .filter(Boolean)
                    .join(" · ")}
                </div>
              )}
            </div>

            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700">Issue category</label>
              <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                {FEEDBACK_CATEGORIES.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setCategory(cat)}
                    className={`rounded-lg border px-2.5 py-1.5 text-left text-[11.5px] font-semibold transition ${
                      category === cat
                        ? "border-[#0d2a5c] bg-[#e8f0fb] text-[#0d2a5c]"
                        : "border-slate-200 bg-white text-slate-700 hover:border-slate-300"
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label
                htmlFor="riva-feedback-note"
                className="mb-1 block text-xs font-bold text-slate-700"
              >
                Optional note (avoid personal details)
              </label>
              <textarea
                id="riva-feedback-note"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                maxLength={500}
                rows={2}
                placeholder="Briefly describe what looked wrong or missing..."
                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs outline-none focus:border-[#0d2a5c] focus:bg-white"
              />
            </div>

            <div className="rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-2 text-[11px] leading-snug text-amber-950">
              <strong>Storage notice:</strong> Reports are saved locally in your browser (under{" "}
              <span className="font-semibold">History &rarr; Reports</span>). No remote feedback
              server is connected yet, so you can export or copy the JSON report after saving.
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-lg bg-[#0d2a5c] px-3.5 py-1.5 text-xs font-bold text-white hover:bg-[#091f45]"
              >
                Save Local Report
              </button>
            </div>
          </form>
        ) : (
          <div className="mt-3 space-y-3">
            <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-950">
              <div className="flex items-center gap-1.5 font-bold">
                <Check className="h-4 w-4 text-emerald-700" />
                Report saved locally (not sent to a remote server)
              </div>
              <p className="mt-1 text-[11px] leading-snug text-emerald-900">
                Category: <strong>{submitted.category}</strong> · ID: <code>{submitted.id}</code>.
                Because RIVA currently runs without a feedback database, this report stays in your
                browser&apos;s local storage until you clear it.
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => void handleCopyJson()}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-[#0d2a5c] hover:bg-slate-50"
              >
                {copied ? (
                  <Check className="h-3.5 w-3.5 text-emerald-600" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
                {copied ? "Copied JSON" : "Copy JSON"}
              </button>
              <button
                type="button"
                onClick={handleDownloadJson}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-[#0d2a5c] hover:bg-slate-50"
              >
                <Download className="h-3.5 w-3.5" /> Download JSON
              </button>
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg bg-[#0d2a5c] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#091f45]"
              >
                Done
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
