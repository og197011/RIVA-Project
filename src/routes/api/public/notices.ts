import { createFileRoute } from "@tanstack/react-router";
import { getNotices } from "@/lib/riva-data";
import { filterNotices } from "@/lib/riva-retrieval";
import { checkRateLimit, getClientIp, sanitizeInput, securityHeaders } from "@/lib/riva-security";

export const Route = createFileRoute("/api/public/notices")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const ip = getClientIp(request);
        const rl = checkRateLimit(`notices:${ip}`, 120, 60_000);
        if (!rl.allowed) {
          return new Response(JSON.stringify({ error: "Rate limit exceeded. Please try again shortly." }), {
            status: 429,
            headers: securityHeaders({ "Retry-After": String(Math.ceil(rl.resetMs / 1000)) }),
          });
        }

        const url = new URL(request.url);
        const q = sanitizeInput(url.searchParams.get("q") ?? "", 160);
        const dept = sanitizeInput(url.searchParams.get("dept") ?? "", 40);
        const reg = sanitizeInput(url.searchParams.get("reg") ?? "", 20);
        const cat = sanitizeInput(url.searchParams.get("cat") ?? "", 50);
        const month = sanitizeInput(url.searchParams.get("month") ?? "", 20);
        const year = sanitizeInput(url.searchParams.get("year") ?? "", 10);
        const sort = sanitizeInput(url.searchParams.get("sort") ?? "newest", 12);
        const page = Number.parseInt(url.searchParams.get("page") ?? "1", 10) || 1;
        const limit = Math.min(100, Math.max(1, Number.parseInt(url.searchParams.get("limit") ?? "20", 10) || 20));

        const allNotices = await getNotices(request);
        const filtered = filterNotices(allNotices, { q, dept, reg, cat, month, year, sort });
        const total = filtered.length;
        const totalPages = Math.max(1, Math.ceil(total / limit));
        const safePage = Math.min(totalPages, Math.max(1, page));
        const start = (safePage - 1) * limit;

        return new Response(
          JSON.stringify({
            ok: true,
            schemaVersion: "4.0.0",
            total,
            page: safePage,
            limit,
            totalPages,
            items: filtered.slice(start, start + limit),
          }),
          { status: 200, headers: securityHeaders({ "Cache-Control": "public, max-age=300" }) },
        );
      },
    },
  },
});
