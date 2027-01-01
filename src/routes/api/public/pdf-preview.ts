import { createFileRoute } from "@tanstack/react-router";
import { checkDualRateLimit, securityHeaders } from "@/lib/riva-security";

/**
 * Universal SSRF-safe Inline PDF Preview Proxy for RIVA.
 *
 * Official `rvrjcce.ac.in` PDFs return `X-Frame-Options: SAMEORIGIN` and dynamic PHP
 * syllabus generators (`syllabus_header_template.php`) also send
 * `Content-Disposition: attachment`, causing blank in-app iframes on cross-origin
 * deployments. This route streams the EXACT unmodified official PDF bytes with
 * same-origin `Content-Disposition: inline` so the browser's native PDF viewer
 * renders navigation, zoom, scroll, search, and `#page=N` jumps cleanly.
 *
 * Security invariants:
 *  - Strict host allowlist ONLY (`rvrjcce.ac.in`, `*.rvrjcce.ac.in`, `courses.rvrjc.ac.in`).
 *  - Re-validates every redirect hop (`redirect: "manual"`, max 4 hops).
 *  - Rejects credentials in URLs, non-http(s) schemes, non-PDF upstream bodies (no HTML proxying).
 *  - 15s upstream timeout, 25 MB streamed size cap, dual-layer rate limiting.
 */

const ALLOWED_PROXY_HOST_RE = /(^|\.)rvrjcce\.ac\.in$/i;
const EXTRA_ALLOWED_PROXY_HOSTS = new Set(["courses.rvrjc.ac.in"]);
const MAX_REDIRECT_HOPS = 4;
const UPSTREAM_TIMEOUT_MS = 15_000;
const MAX_PDF_BYTES = 25 * 1024 * 1024;

function validateAllowedPdfUrl(raw: string): URL | null {
  if (!raw || raw.length > 2048) return null;
  let parsed: URL;
  try {
    parsed = new URL(raw.trim().replace(/ /g, "%20"));
  } catch {
    return null;
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return null;
  if (parsed.username || parsed.password) return null;
  const host = parsed.hostname.toLowerCase();
  if (!ALLOWED_PROXY_HOST_RE.test(host) && !EXTRA_ALLOWED_PROXY_HOSTS.has(host)) {
    return null;
  }
  return parsed;
}

function sanitizePdfFilename(target: URL): string {
  const subcode = target.searchParams.get("subcode");
  const branch = target.searchParams.get("branch");
  if (subcode) {
    const clean =
      `Syllabus_${(branch || "").replace(/[^a-zA-Z0-9]/g, "")}${subcode.replace(/[^a-zA-Z0-9]/g, "")}`.toUpperCase();
    return `${clean}.pdf`;
  }
  const seg = decodeURIComponent(target.pathname.split("/").pop() || "official-document.pdf");
  const cleaned = seg.replace(/[^a-zA-Z0-9._-]+/g, "_").replace(/^_+|_+$/g, "");
  if (!cleaned) return "official-document.pdf";
  return cleaned.toLowerCase().endsWith(".pdf") ? cleaned : `${cleaned}.pdf`;
}

function jsonError(status: number, reason: string, message: string): Response {
  return new Response(JSON.stringify({ ok: false, reason, message }), {
    status,
    headers: securityHeaders({ "Cache-Control": "no-store" }),
  });
}

function startsWithPdfMagic(bytes: Uint8Array): boolean {
  // "%PDF-" = 0x25 0x50 0x44 0x46 0x2D (allow tiny leading whitespace/BOM if present)
  const limit = Math.min(bytes.length - 4, 64);
  for (let i = 0; i <= limit; i++) {
    if (
      bytes[i] === 0x25 &&
      bytes[i + 1] === 0x50 &&
      bytes[i + 2] === 0x44 &&
      bytes[i + 3] === 0x46 &&
      bytes[i + 4] === 0x2d
    ) {
      return true;
    }
  }
  return false;
}

async function fetchOfficialWithSafeRedirects(
  initialUrl: URL,
  method: "GET" | "HEAD",
  extraHeaders?: Record<string, string>,
): Promise<{ res: Response; finalUrl: URL } | { error: Response }> {
  let current = initialUrl;
  for (let hop = 0; hop <= MAX_REDIRECT_HOPS; hop++) {
    let res: Response;
    try {
      res = await fetch(current.toString(), {
        method,
        redirect: "manual",
        signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
        headers: {
          "User-Agent": "RIVA-PDF-Preview/1.0 (+https://rvrjcce.ac.in)",
          Accept: "application/pdf,*/*;q=0.5",
          ...(extraHeaders ?? {}),
        },
      });
    } catch (err) {
      const isTimeout =
        err instanceof Error && (err.name === "TimeoutError" || err.name === "AbortError");
      return {
        error: jsonError(
          isTimeout ? 504 : 502,
          isTimeout ? "upstream_timeout" : "upstream_fetch_failed",
          isTimeout
            ? "The official PDF server took too long to respond. Use Open / Download to open it directly."
            : "Could not reach the official PDF server right now. Use Open / Download to view it directly.",
        ),
      };
    }

    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers.get("location");
      if (!loc) {
        return {
          error: jsonError(
            502,
            "upstream_redirect_invalid",
            "The official server returned an incomplete redirect. Use Open / Download instead.",
          ),
        };
      }
      let nextRaw: string;
      try {
        nextRaw = new URL(loc, current).toString();
      } catch {
        return {
          error: jsonError(
            403,
            "redirect_blocked",
            "Blocked an invalid redirect from the upstream document server.",
          ),
        };
      }
      const nextUrl = validateAllowedPdfUrl(nextRaw);
      if (!nextUrl) {
        return {
          error: jsonError(
            403,
            "redirect_host_not_allowed",
            "This document redirected outside the official RVRJC host. Use Open / Download to open it directly.",
          ),
        };
      }
      current = nextUrl;
      continue;
    }

    return { res, finalUrl: current };
  }

  return {
    error: jsonError(
      502,
      "too_many_redirects",
      "The official server redirected too many times. Use Open / Download instead.",
    ),
  };
}

function pdfResponseHeaders(
  filename: string,
  contentLength?: number,
  proxyMode: "stream" | "head" = "stream",
): Record<string, string> {
  return {
    "Content-Type": "application/pdf",
    "Content-Disposition": `inline; filename="${filename}"`,
    "Accept-Ranges": "none",
    "X-RIVA-Proxy-Mode": proxyMode,
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "SAMEORIGIN",
    "Content-Security-Policy": "frame-ancestors 'self'",
    "Referrer-Policy": "strict-origin-when-cross-origin",
    "Cache-Control": "public, max-age=1800, stale-while-revalidate=3600",
    ...(contentLength !== undefined ? { "Content-Length": String(contentLength) } : {}),
  };
}

async function handlePdfPreview(request: Request, isHead: boolean): Promise<Response> {
  const rl = checkDualRateLimit(request, {
    routePrefix: "pdf-preview",
    sessionLimit: 60,
    ipAggregateLimit: 600,
    ipInvalidCookieLimit: 10,
    issueCookieOnMissing: false,
  });
  if (!rl.allowed) {
    return jsonError(
      429,
      "rate_limited",
      "Too many preview requests right now. Please wait a moment or use Open / Download.",
    );
  }

  const reqUrl = new URL(request.url);
  const rawTarget = reqUrl.searchParams.get("url") ?? "";
  const targetUrl = validateAllowedPdfUrl(rawTarget);
  if (!targetUrl) {
    return jsonError(
      403,
      "host_not_allowed",
      "In-app proxy preview is only enabled for official RVRJC PDF hosts. Use Open / Download instead.",
    );
  }

  // HEAD preflight: verify status/content-type/size; fall back to a tiny ranged GET if upstream disallows HEAD.
  if (isHead) {
    let fetched = await fetchOfficialWithSafeRedirects(targetUrl, "HEAD");
    if ("error" in fetched) return fetched.error;
    if (fetched.res.status === 405 || fetched.res.status === 501 || fetched.res.status === 403) {
      fetched = await fetchOfficialWithSafeRedirects(targetUrl, "GET", { Range: "bytes=0-1023" });
      if ("error" in fetched) return fetched.error;
    }
    const { res, finalUrl } = fetched;
    if (!res.ok && res.status !== 206) {
      return jsonError(
        res.status === 404 ? 404 : 502,
        "upstream_http_error",
        res.status === 404
          ? "The official PDF link returned 404 (not found). Try Source Page or Open / Download."
          : `The official PDF server returned HTTP ${res.status}. Use Open / Download to try directly.`,
      );
    }
    const lenRaw = res.headers.get("content-length");
    const len = lenRaw ? Number.parseInt(lenRaw, 10) : NaN;
    if (res.status === 200 && Number.isFinite(len) && len > MAX_PDF_BYTES) {
      return jsonError(
        413,
        "file_too_large",
        "This official PDF is too large for inline preview (over 25 MB). Use Open / Download to view it directly.",
      );
    }
    const ct = (res.headers.get("content-type") ?? "").toLowerCase();
    let looksPdf = ct.includes("application/pdf");
    if (!looksPdf && res.body) {
      // Peek first chunk on ranged GET fallback (e.g. generic octet-stream)
      const reader = res.body.getReader();
      try {
        const first = await reader.read();
        if (first.value && startsWithPdfMagic(first.value)) looksPdf = true;
      } finally {
        await reader.cancel().catch(() => {});
      }
    } else if (res.body) {
      await res.body.cancel().catch(() => {});
    }
    if (!looksPdf && !targetUrl.pathname.toLowerCase().endsWith(".pdf")) {
      return jsonError(
        415,
        "upstream_not_pdf",
        "This official link does not return an inline PDF document. Use Open / Download or Source Page instead.",
      );
    }
    if (!looksPdf && ct.includes("text/html")) {
      return jsonError(
        415,
        "upstream_not_pdf",
        "The official server returned a web page instead of a PDF. Use Open / Download or Source Page instead.",
      );
    }
    return new Response(null, {
      status: 200,
      headers: pdfResponseHeaders(
        sanitizePdfFilename(finalUrl),
        res.status === 200 && Number.isFinite(len) && len > 0 ? len : undefined,
        "head",
      ),
    });
  }

  // GET: true streaming with upfront %PDF- magic-byte check & strict 25 MB cap (no double-buffering).
  const fetched = await fetchOfficialWithSafeRedirects(targetUrl, "GET");
  if ("error" in fetched) return fetched.error;
  const { res, finalUrl } = fetched;
  if (!res.ok) {
    return jsonError(
      res.status === 404 ? 404 : 502,
      "upstream_http_error",
      res.status === 404
        ? "The official PDF link returned 404 (not found). Try Source Page or Open / Download."
        : `The official PDF server returned HTTP ${res.status}. Use Open / Download to try directly.`,
    );
  }
  const lenRaw = res.headers.get("content-length");
  const len = lenRaw ? Number.parseInt(lenRaw, 10) : NaN;
  if (Number.isFinite(len) && len > MAX_PDF_BYTES) {
    await res.body?.cancel().catch(() => {});
    return jsonError(
      413,
      "file_too_large",
      "This official PDF is too large for inline preview (over 25 MB). Use Open / Download to view it directly.",
    );
  }
  if (!res.body) {
    return jsonError(
      502,
      "upstream_empty",
      "The official PDF server returned an empty response. Use Open / Download instead.",
    );
  }

  const reader = res.body.getReader();
  const preambleChunks: Uint8Array[] = [];
  let preambleBytes = 0;
  let streamDone = false;

  // Peek up to 69 bytes so `%PDF-` magic-byte verification runs BEFORE sending HTTP 200 headers.
  try {
    while (preambleBytes < 69) {
      const { done, value } = await reader.read();
      if (done) {
        streamDone = true;
        break;
      }
      if (!value || value.byteLength === 0) continue;
      preambleBytes += value.byteLength;
      if (preambleBytes > MAX_PDF_BYTES) {
        await reader.cancel().catch(() => {});
        return jsonError(
          413,
          "file_too_large",
          "This official PDF exceeded the 25 MB inline preview cap. Use Open / Download to open it directly.",
        );
      }
      preambleChunks.push(value);
      if (preambleBytes >= 5) {
        const probe = new Uint8Array(preambleBytes);
        let pos = 0;
        for (const ch of preambleChunks) {
          probe.set(ch, pos);
          pos += ch.byteLength;
        }
        if (startsWithPdfMagic(probe)) break;
      }
    }
  } catch (err) {
    await reader.cancel().catch(() => {});
    const isTimeout =
      err instanceof Error && (err.name === "TimeoutError" || err.name === "AbortError");
    return jsonError(
      isTimeout ? 504 : 502,
      isTimeout ? "upstream_timeout" : "upstream_stream_error",
      "Interrupted while loading the official PDF. Use Open / Download to open it directly.",
    );
  }

  if (preambleBytes === 0) {
    await reader.cancel().catch(() => {});
    return jsonError(
      502,
      "upstream_empty",
      "The official PDF server returned an empty file. Use Open / Download instead.",
    );
  }

  const preamble = new Uint8Array(preambleBytes);
  let pOffset = 0;
  for (const ch of preambleChunks) {
    preamble.set(ch, pOffset);
    pOffset += ch.byteLength;
  }
  if (!startsWithPdfMagic(preamble)) {
    await reader.cancel().catch(() => {});
    return jsonError(
      415,
      "upstream_not_pdf",
      "This official link returned non-PDF content (for example a web page). Use Open / Download or Source Page instead.",
    );
  }

  // Pump remaining chunks directly through a ReadableStream (peak memory = single chunk).
  let totalStreamed = preambleBytes;
  const pdfStream = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(preamble);
      if (streamDone) {
        controller.close();
      }
    },
    async pull(controller) {
      try {
        const { done, value } = await reader.read();
        if (done) {
          controller.close();
          return;
        }
        if (!value || value.byteLength === 0) return;
        totalStreamed += value.byteLength;
        if (totalStreamed > MAX_PDF_BYTES) {
          await reader.cancel().catch(() => {});
          controller.error(new Error("PDF exceeded 25 MB inline preview limit"));
          return;
        }
        controller.enqueue(value);
      } catch (err) {
        await reader.cancel().catch(() => {});
        controller.error(err);
      }
    },
    async cancel() {
      await reader.cancel().catch(() => {});
    },
  });

  const safeLen =
    Number.isFinite(len) && len > 0 && len <= MAX_PDF_BYTES && len >= preambleBytes
      ? len
      : streamDone
        ? preambleBytes
        : undefined;

  return new Response(pdfStream, {
    status: 200,
    headers: pdfResponseHeaders(sanitizePdfFilename(finalUrl), safeLen, "stream"),
  });
}

export const Route = createFileRoute("/api/public/pdf-preview")({
  server: {
    handlers: {
      GET: async ({ request }) => handlePdfPreview(request, false),
      HEAD: async ({ request }) => handlePdfPreview(request, true),
    },
  },
});
