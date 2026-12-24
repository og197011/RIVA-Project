import { createFileRoute } from "@tanstack/react-router";
import { getCatalogue } from "@/lib/riva-data";
import { searchCatalogue } from "@/lib/riva-retrieval";
import { checkRateLimit, getClientIp, sanitizeInput, securityHeaders } from "@/lib/riva-security";

export const Route = createFileRoute("/api/public/documents")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const ip = getClientIp(request);
        const rl = checkRateLimit(`docs:${ip}`, 120, 60_000);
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
        const type = sanitizeInput(url.searchParams.get("type") ?? "", 60);
        const fmt = sanitizeInput(url.searchParams.get("fmt") ?? "", 20);
        const status = sanitizeInput(url.searchParams.get("status") ?? "", 40);
        const avail = sanitizeInput(url.searchParams.get("avail") ?? "", 30);
        const page = Number.parseInt(url.searchParams.get("page") ?? "1", 10) || 1;
        const limit = Number.parseInt(url.searchParams.get("limit") ?? "24", 10) || 24;

        const catalogue = await getCatalogue(request);
        const result = searchCatalogue(catalogue, { q, dept, reg, cat, type, fmt, status, avail, page, limit });

        return new Response(
          JSON.stringify({
            ok: true,
            schemaVersion: "4.0.0",
            ...result,
          }),
          { status: 200, headers: securityHeaders({ "Cache-Control": "public, max-age=300" }) },
        );
      },
    },
  },
});
