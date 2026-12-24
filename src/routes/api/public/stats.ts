import { createFileRoute } from "@tanstack/react-router";
import { getStats } from "@/lib/riva-data";
import { checkRateLimit, getClientIp, securityHeaders } from "@/lib/riva-security";

export const Route = createFileRoute("/api/public/stats")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const ip = getClientIp(request);
        const rl = checkRateLimit(`stats:${ip}`, 120, 60_000);
        if (!rl.allowed) {
          return new Response(JSON.stringify({ error: "Rate limit exceeded." }), {
            status: 429,
            headers: securityHeaders({ "Retry-After": String(Math.ceil(rl.resetMs / 1000)) }),
          });
        }

        const stats = await getStats(request);
        if (!stats) {
          return new Response(JSON.stringify({ ok: false, error: "Stats index not available yet." }), {
            status: 503,
            headers: securityHeaders(),
          });
        }
        return new Response(JSON.stringify({ ok: true, schemaVersion: "4.0.0", ...stats }), {
          status: 200,
          headers: securityHeaders({ "Cache-Control": "public, max-age=300" }),
        });
      },
    },
  },
});
