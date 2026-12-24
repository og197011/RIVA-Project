import { useEffect } from "react";
import { ExternalLink, X } from "lucide-react";

function toPreviewUrl(rawUrl: string): string {
  try {
    const u = new URL(rawUrl);
    if (u.hostname.toLowerCase() === "drive.google.com") {
      const m = u.pathname.match(/\/file\/d\/([^/?#]+)/);
      if (m?.[1]) return `https://drive.google.com/file/d/${m[1]}/preview`;
    }
    return rawUrl;
  } catch {
    return "";
  }
}

export function DocumentPreviewModal({
  title,
  url,
  onClose,
}: {
  title: string;
  url: string;
  onClose: () => void;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const embedUrl = toPreviewUrl(url);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#091f45]/60 p-3 sm:p-6">
      <div className="flex h-[86vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
        <div className="flex items-center justify-between gap-3 bg-[#0d2a5c] px-4 py-3 text-white">
          <div className="min-w-0 truncate text-sm font-bold">{title}</div>
          <div className="flex shrink-0 items-center gap-2">
            <a
              href={url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 rounded-lg bg-[#e2761b] px-3 py-1.5 text-xs font-bold text-white"
            >
              Open / Download <ExternalLink className="h-3.5 w-3.5" />
            </a>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close document preview"
              className="rounded-md p-1.5 hover:bg-white/15"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
        <div className="relative flex-1 bg-slate-100">
          {embedUrl ? (
            <iframe
              src={embedUrl}
              title={title}
              className="h-full w-full border-0"
              referrerPolicy="no-referrer-when-downgrade"
            />
          ) : (
            <div className="flex h-full items-center justify-center text-sm text-slate-600">
              Preview unavailable for this URL. Use Open / Download above.
            </div>
          )}
        </div>
        <div className="border-t border-slate-200 bg-slate-50 px-4 py-2 text-[11px] text-slate-500">
          If the official server restricts embedding, click <strong>Open / Download</strong> to view
          the document directly from the official source.
        </div>
      </div>
    </div>
  );
}
