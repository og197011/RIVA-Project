import { createFileRoute } from "@tanstack/react-router";
import { getStats } from "@/lib/riva-data";
import { checkDualRateLimit, securityHeaders } from "@/lib/riva-security";

export const Route = createFileRoute("/api/public/stats")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        // Cacheable GET route: validate signed session cookie when present, never emit Set-Cookie.
        const rl = checkDualRateLimit(request, {
          routePrefix: "stats",
          sessionLimit: 60,
          ipAggregateLimit: 600,
          ipInvalidCookieLimit: 10,
          issueCookieOnMissing: false,
        });
        if (!rl.allowed) {
          return new Response(JSON.stringify({ error: "Rate limit exceeded." }), {
            status: 429,
            headers: securityHeaders({
              "Retry-After": String(Math.max(1, Math.ceil(rl.resetMs / 1000))),
              "RateLimit-Limit": String(rl.limit),
              "RateLimit-Remaining": "0",
            }),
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
