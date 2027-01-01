import { useEffect, useMemo, useState } from "react";
import { AlertCircle, ExternalLink, FileText, Loader2, X } from "lucide-react";

export type PreviewMeta = {
  page?: number | undefined;
  sourcePage?: string | undefined;
};

type PreviewResolution =
  | { kind: "proxy_pdf"; embedUrl: string; probeUrl: string; page?: number | undefined }
  | { kind: "drive_embed"; embedUrl: string }
  | { kind: "external_only"; reason: string };

const RVRJC_HOST_RE = /(^|\.)rvrjcce\.ac\.in$/i;

function safeHttpUrl(raw: string | undefined): string {
  if (!raw) return "";
  try {
    const u = new URL(raw.trim().replace(/ /g, "%20"));
    return u.protocol === "https:" || u.protocol === "http:" ? u.toString() : "";
  } catch {
    return "";
  }
}

function resolvePreviewTarget(rawUrl: string, page?: number): PreviewResolution {
  const safe = safeHttpUrl(rawUrl);
  if (!safe) {
    return { kind: "external_only", reason: "Preview is unavailable for this document URL." };
  }
  let u: URL;
  try {
    u = new URL(safe);
  } catch {
    return { kind: "external_only", reason: "Preview is unavailable for this document URL." };
  }

  const host = u.hostname.toLowerCase();

  // Google Drive files: `/preview` removes X-Frame-Options and renders Google's viewer natively.
  if (host === "drive.google.com") {
    const fileMatch = u.pathname.match(/\/file\/d\/([^/?#]+)/);
    const idParam = u.searchParams.get("id");
    const fileId = fileMatch?.[1] || idParam;
    if (fileId) {
      return {
        kind: "drive_embed",
        embedUrl: `https://drive.google.com/file/d/${encodeURIComponent(fileId)}/preview`,
      };
    }
    return {
      kind: "external_only",
      reason: "This Google Drive link cannot be embedded directly. Use Open / Download to view it.",
    };
  }

  // Google Docs / Sheets / Slides: convert edit/view URLs to `/preview`.
  if (host === "docs.google.com") {
    const docMatch = u.pathname.match(/\/(document|spreadsheets|presentation)\/d\/([^/?#]+)/);
    if (docMatch?.[1] && docMatch[2]) {
      return {
        kind: "drive_embed",
        embedUrl: `https://docs.google.com/${docMatch[1]}/d/${encodeURIComponent(docMatch[2])}/preview`,
      };
    }
    return {
      kind: "external_only",
      reason: "This Google Docs link cannot be embedded directly. Use Open / Download to view it.",
    };
  }

  // Official RVRJC hosts (`rvrjcce.ac.in`, `*.rvrjcce.ac.in`, `courses.rvrjc.ac.in`):
  // Route through our SSRF-safe same-origin inline PDF proxy to bypass X-Frame-Options: SAMEORIGIN
  // and `Content-Disposition: attachment` on dynamic syllabus generators (e.g. syllabus_header_template.php).
  if (RVRJC_HOST_RE.test(host) || host === "courses.rvrjc.ac.in") {
    const validPage =
      typeof page === "number" && Number.isInteger(page) && page >= 1 && page <= 2000
        ? page
        : undefined;
    const probeUrl = `/api/public/pdf-preview?url=${encodeURIComponent(u.toString())}`;
    const embedUrl = validPage ? `${probeUrl}#page=${validPage}` : probeUrl;
    return { kind: "proxy_pdf", embedUrl, probeUrl, ...(validPage ? { page: validPage } : {}) };
  }

  return {
    kind: "external_only",
    reason:
      "This external source cannot be embedded inside the in-app viewer. Use Open / Download to view the original file.",
  };
}

export function DocumentPreviewModal({
  title,
  url,
  page,
  sourcePage,
  onClose,
}: {
  title: string;
  url: string;
  page?: number | undefined;
  sourcePage?: string | undefined;
  onClose: () => void;
}) {
  const resolution = useMemo(() => resolvePreviewTarget(url, page), [url, page]);
  const safeDirectUrl = safeHttpUrl(url);
  const safeSourcePage = safeHttpUrl(sourcePage);
  const showSourcePage = Boolean(safeSourcePage && safeSourcePage !== safeDirectUrl);

  const [status, setStatus] = useState<"checking" | "ready" | "error">(
    resolution.kind === "external_only" ? "error" : "checking",
  );
  const [errorMsg, setErrorMsg] = useState<string>(
    resolution.kind === "external_only" ? resolution.reason : "",
  );
  const [driveSlow, setDriveSlow] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    setDriveSlow(false);

    if (resolution.kind === "external_only") {
      setStatus("error");
      setErrorMsg(resolution.reason);
      return;
    }

    if (resolution.kind === "drive_embed") {
      setStatus("checking");
      setErrorMsg("");
      const slowTimer = setTimeout(() => {
        if (active) setDriveSlow(true);
      }, 8000);
      return () => {
        active = false;
        clearTimeout(slowTimer);
      };
    }

    // `proxy_pdf`: preflight check via HEAD so broken/404/non-PDF/oversized files
    // display a clear honest fallback immediately instead of a blank white iframe.
    setStatus("checking");
    setErrorMsg("");
    (async () => {
      try {
        const res = await fetch(resolution.probeUrl, {
          method: "HEAD",
          signal: controller.signal,
        });
        if (!active) return;
        const ct = (res.headers.get("content-type") ?? "").toLowerCase();
        if (res.ok && ct.includes("application/pdf")) {
          setStatus("ready");
          return;
        }
        // Try reading structured error details via GET (HEAD has no response body)
        let msg =
          res.status === 404
            ? "The official PDF link returned 404 (not found). Try Source Page or Open / Download."
            : res.status === 413
              ? "This official PDF is too large for inline preview (over 25 MB). Use Open / Download to open it directly."
              : res.status === 415
                ? "This official link does not serve an inline PDF document. Use Open / Download or Source Page instead."
                : "Inline preview is unavailable for this official document right now. Use Open / Download to view it directly.";
        try {
          const detailRes = await fetch(resolution.probeUrl, {
            method: "GET",
            signal: controller.signal,
          });
          const detailCt = (detailRes.headers.get("content-type") ?? "").toLowerCase();
          if (detailCt.includes("application/json")) {
            const data = (await detailRes.json().catch(() => null)) as { message?: unknown } | null;
            if (typeof data?.message === "string" && data.message.trim()) {
              msg = data.message.trim();
            }
          } else {
            await detailRes.body?.cancel().catch(() => {});
          }
        } catch {
          // Keep status-based safe message
        }
        if (active) {
          setStatus("error");
          setErrorMsg(msg);
        }
      } catch (err) {
        if (!active) return;
        if (err instanceof Error && err.name === "AbortError") return;
        setStatus("error");
        setErrorMsg(
          "Could not load the in-app PDF preview right now. Use Open / Download to view the official document directly.",
        );
      }
    })();

    return () => {
      active = false;
      controller.abort();
    };
  }, [resolution]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#091f45]/60 p-2 sm:p-5"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="flex h-[90dvh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2 bg-[#0d2a5c] px-3 py-2.5 text-white sm:px-4">
          <div className="flex min-w-0 items-center gap-2">
            <FileText className="h-4 w-4 shrink-0 text-white/80" />
            <div className="min-w-0 truncate text-xs font-bold sm:text-sm">{title}</div>
            {resolution.kind === "proxy_pdf" && resolution.page && (
              <span className="shrink-0 rounded bg-white/15 px-1.5 py-0.5 text-[10px] font-semibold">
                Page {resolution.page}
              </span>
            )}
          </div>
          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            {showSourcePage && (
              <a
                href={safeSourcePage}
                target="_blank"
                rel="noopener noreferrer"
                className="hidden items-center gap-1 rounded-lg border border-white/25 px-2.5 py-1.5 text-[11px] font-semibold text-white transition hover:bg-white/10 sm:inline-flex"
              >
                Source Page <ExternalLink className="h-3 w-3" />
              </a>
            )}
            {safeDirectUrl && (
              <a
                href={safeDirectUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 rounded-lg bg-[#e2761b] px-2.5 py-1.5 text-[11px] font-bold text-white transition hover:bg-[#c86614] sm:px-3 sm:text-xs"
              >
                Open / Download <ExternalLink className="h-3.5 w-3.5" />
              </a>
            )}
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

        <div className="relative flex-1 overflow-hidden bg-slate-100">
          {status === "error" ? (
            <div className="flex h-full flex-col items-center justify-center px-6 text-center">
              <div className="flex h-12 w-12 items-center justify-center rounded-full bg-amber-100 text-amber-800">
                <AlertCircle className="h-6 w-6" />
              </div>
              <p className="mt-3 text-sm font-bold text-slate-900">
                In-app preview could not be loaded
              </p>
              <p className="mt-1.5 max-w-md text-xs leading-relaxed text-slate-600">{errorMsg}</p>
              <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                {safeDirectUrl && (
                  <a
                    href={safeDirectUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#0d2a5c] px-4 py-2 text-xs font-bold text-white transition hover:bg-[#091f45]"
                  >
                    Open / Download Official PDF <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                )}
                {showSourcePage && (
                  <a
                    href={safeSourcePage}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 transition hover:border-[#0d2a5c] hover:text-[#0d2a5c]"
                  >
                    Open Source Page <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                )}
              </div>
            </div>
          ) : (
            <>
              {status === "checking" && (
                <div className="pointer-events-none absolute inset-0 z-10 flex flex-col items-center justify-center bg-slate-100/95 px-6 text-center">
                  <Loader2 className="h-6 w-6 animate-spin text-[#0d2a5c]" />
                  <p className="mt-2.5 text-xs font-semibold text-slate-700">
                    Loading official document preview…
                  </p>
                  {driveSlow && resolution.kind === "drive_embed" && (
                    <p className="mt-2 max-w-sm text-[11px] text-slate-500">
                      This external viewer is taking longer than usual. If your browser blocks
                      embedded previews, click <strong>Open / Download</strong> above.
                    </p>
                  )}
                </div>
              )}

              {resolution.kind === "proxy_pdf" && status === "ready" && (
                <iframe
                  src={resolution.embedUrl}
                  title={title}
                  className="h-full w-full border-0 bg-white"
                  referrerPolicy="same-origin"
                />
              )}

              {resolution.kind === "drive_embed" && (
                <iframe
                  src={resolution.embedUrl}
                  title={title}
                  className="h-full w-full border-0 bg-white"
                  allow="autoplay"
                  referrerPolicy="no-referrer-when-downgrade"
                  onLoad={() => setStatus("ready")}
                  onError={() => {
                    setStatus("error");
                    setErrorMsg(
                      "The document host blocked embedded preview in this browser. Click Open / Download to view the original file directly.",
                    );
                  }}
                />
              )}
            </>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-slate-50 px-3 py-1.5 text-[10.5px] text-slate-500 sm:px-4">
          <span>
            Showing the original official document. Use viewer controls to zoom, scroll, or jump
            between pages.
          </span>
          {showSourcePage && (
            <a
              href={safeSourcePage}
              target="_blank"
              rel="noopener noreferrer"
              className="font-semibold text-[#0d2a5c] hover:underline sm:hidden"
            >
              Source Page
            </a>
          )}
        </div>
      </div>
    </div>
  );
}
