import { createFileRoute } from "@tanstack/react-router";
import { getFacultyDirectory } from "@/lib/riva-data";
import { buildDepartmentSummaries, isHodDesignation } from "@/lib/riva-faculty";
import { checkDualRateLimit, securityHeaders } from "@/lib/riva-security";

export const Route = createFileRoute("/api/public/faculty")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const rl = checkDualRateLimit(request, {
          routePrefix: "faculty",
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

        const dir = await getFacultyDirectory(request);
        if (!dir) {
          return new Response(
            JSON.stringify({ ok: false, error: "Faculty directory is not available yet." }),
            {
              status: 503,
              headers: securityHeaders(),
            },
          );
        }

        const url = new URL(request.url);
        const deptParam = (url.searchParams.get("dept") ?? "").trim().toUpperCase();
        const roleParam = (url.searchParams.get("role") ?? "").trim().toLowerCase();
        const qParam = (url.searchParams.get("q") ?? "").trim().toLowerCase();

        const departments = buildDepartmentSummaries(dir);
        let people = dir.people;

        if (deptParam && deptParam !== "ALL") {
          people = people.filter((p) => p.departmentCode.toUpperCase() === deptParam);
        }
        if (roleParam && roleParam !== "all") {
          if (roleParam === "hod" || roleParam === "hods") {
            people = people.filter((p) => p.roleType === "faculty" && isHodDesignation(p.designation));
          } else {
            people = people.filter((p) => p.roleType === roleParam);
          }
        }
        if (qParam) {
          people = people.filter((p) => {
            const hay = `${p.name} ${p.designation} ${p.department} ${p.departmentCode} ${p.qualification} ${p.subjects} ${p.researchInterests} ${p.officialEmail}`.toLowerCase();
            return hay.includes(qParam);
          });
        }

        return new Response(
          JSON.stringify({
            ok: true,
            schemaVersion: "1.0.0",
            generated_at_utc: dir.generated_at_utc,
            source_base_url: dir.source_base_url,
            official_helpline: dir.official_helpline,
            totals: dir.totals,
            departments: departments.map((d) => ({
              departmentCode: d.departmentCode,
              department: d.department,
              facultyCount: d.facultyCount,
              supportingCount: d.supportingCount,
              hodNames: d.hodNames,
              facultySourcePage: d.facultySourcePage,
              supportingSourcePage: d.supportingSourcePage,
            })),
            departmentHods: departments,
            peopleCount: people.length,
            people,
            unreachable_pages: dir.unreachable_pages,
          }),
          {
            status: 200,
            headers: securityHeaders({ "Cache-Control": "public, max-age=300" }),
          },
        );
      },
    },
  },
});
