import { createFileRoute } from "@tanstack/react-router";
import { KB, type KbChunk } from "@/lib/rvrjc-kb";
import {
  contextFromHistory,
  contextTitle,
  expandQuery,
  mergeContext,
  parseContext,
  type StudentContext,
} from "@/lib/rvrjc-intent";
import { getCatalogue, getNotices, getRetrievalIndex } from "@/lib/riva-data";
import {
  runStrictAcademicRetrieval,
  type TurnMsg,
} from "@/lib/riva-retrieval";
import {
  checkRateLimit,
  getClientIp,
  isPromptInjectionAttempt,
  safeExternalUrl,
  sanitizeInput,
  securityHeaders,
} from "@/lib/riva-security";

/**
 * POST /api/public/ask (RIVA v4.0)
 *
 * Layered, deterministic-first institutional AI pipeline:
 *  1. Rate limiting, strict input validation, prompt-injection guard.
 *  2. Small-talk handler for greetings / help.
 *  3. Strict Academic Document & Notice Retrieval (v4.0):
 *     Identity = REGULATION + SUBJECT CODE + DOCUMENT TYPE.
 *     NEVER substitutes R24↔R20, CS215↔CS216, Theory↔Lab, Syllabus↔Question Bank, or Dept↔Dept.
 *     Supports multi-turn clarification, course comparisons, SGPA/CGPA/regulation queries, notices.
 *  4. Verified Institutional Knowledge Base (admissions, fees, hostel, library, placements, calendar, etc.).
 *  5. Optional server-side external backend hook (only if RIVA_N8N_WEBHOOK_URL or LOVABLE_API_KEY env var is configured;
 *     NEVER hardcodes dead webhook URLs or overrides strict academic document retrieval!).
 *  6. Honest abstention when unsupported — never hallucinates facts or URLs.
 */

const STOP = new Set([
  "the", "a", "an", "is", "are", "was", "of", "for", "to", "in", "on", "at", "and", "or",
  "do", "does", "did", "how", "what", "when", "where", "which", "who", "why", "i", "my",
  "me", "can", "could", "should", "would", "please", "tell", "about", "there", "this",
  "that", "it", "be", "you", "your", "get", "find", "any", "much", "many", "bro", "sir",
  "pls", "plz", "give", "show", "need", "want", "know",
]);

function tokens(s: string): string[] {
  return s
    .toLowerCase()
    .replace(/[^a-z0-9\s.&]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length > 1 && !STOP.has(w));
}

function scoreKbChunk(question: string, chunk: KbChunk): number {
  const q = question.toLowerCase();
  const qTokens = tokens(question);
  if (qTokens.length === 0) return 0;

  let hits = 0;
  for (const kw of chunk.keywords) {
    if (kw.includes(" ")) {
      if (q.includes(kw)) hits += 2.5;
    } else if (qTokens.includes(kw)) {
      hits += 1;
    }
  }
  if (q.includes(chunk.topic.toLowerCase())) hits += 2;
  return hits / Math.max(3, qTokens.length);
}

function contextBoost(chunk: KbChunk, ctx: StudentContext): number {
  let b = 0;
  const text = `${chunk.answer} ${chunk.topic}`.toLowerCase();
  if (ctx.regulation && text.includes(ctx.regulation.toLowerCase())) b += 0.1;
  if (ctx.exam?.startsWith("mid") && /\bmid\b/.test(text)) b += 0.12;
  if (ctx.exam === "semester-end" && /semester-end|hall ticket/.test(text)) b += 0.1;
  if (ctx.program && text.includes(ctx.program.toLowerCase())) b += 0.05;
  return b;
}

function smallTalk(question: string): string | null {
  const q = question
    .toLowerCase()
    .replace(/[^a-z\s']/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  if (/^(hi|hello|hey|namaste|hii|good morning|good evening|good afternoon)(\s+riva|\s+there|\s+bot)?$/.test(q)) {
    return (
      "Namaste! I'm RIVA — the RVRJC Intelligent Virtual Assistant.\n\n" +
      "I can help with:\n" +
      "• Exact syllabus & lab PDFs — e.g. \"R24 CS215 syllabus\" or \"R26 CS111 PDF\"\n" +
      "• Course comparisons — e.g. \"Compare R24 CS215 and R24 CS216\"\n" +
      "• Academic regulations, SGPA/CGPA, attendance — e.g. \"R24 B.Tech attendance rules\"\n" +
      "• Latest notices & exam schedules — e.g. \"Show latest examination notifications\"\n" +
      "• Admissions, fees, hostel, library, placements, and campus directions"
    );
  }
  if (/^(thanks|thank you|thankyou|ty)(\s+so\s+much|\s+riva)?$/.test(q)) {
    return "Happy to help! Ask me anytime about RVRJC syllabi, regulations, notices, fees, or campus facilities.";
  }
  if (/^(bye|goodbye|see you)$/.test(q)) {
    return "Bye! All the best with your studies at RVRJC.";
  }
  if (/^(who are you|what is riva|your name|what can you do|help)$/.test(q)) {
    return (
      "I'm RIVA (RVRJC Intelligent Virtual Assistant) for R.V.R. & J.C. College of Engineering (Autonomous), Chowdavaram, Guntur.\n\n" +
      "I retrieve strictly grounded information and official documents using exact academic identifiers " +
      "(Regulation + Subject Code + Document Type). I never substitute one regulation, subject code, theory/lab, or document type for another."
    );
  }
  return null;
}

const respond = (body: Record<string, unknown>, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: securityHeaders(),
  });

export const Route = createFileRoute("/api/public/ask")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        // 1. Rate limiting
        const ip = getClientIp(request);
        const rl = checkRateLimit(`ask:${ip}`, 45, 60_000);
        if (!rl.allowed) {
          return new Response(
            JSON.stringify({
              ok: false,
              error: "Too many requests. Please wait a moment and try again.",
            }),
            {
              status: 429,
              headers: securityHeaders({
                "Retry-After": String(Math.ceil(rl.resetMs / 1000)),
              }),
            },
          );
        }

        // 2. Request size & JSON validation
        const contentLen = Number.parseInt(request.headers.get("content-length") ?? "0", 10);
        if (contentLen > 32_768) {
          return respond({ ok: false, error: "Request body too large." }, 413);
        }

        let question = "";
        let history: TurnMsg[] = [];
        try {
          const body = (await request.json()) as {
            question?: unknown;
            query?: unknown;
            message?: unknown;
            history?: unknown;
          };
          const rawQ = body.question ?? body.query ?? body.message;
          if (typeof rawQ === "string" && rawQ.trim().length > 600) {
            return respond(
              {
                ok: false,
                status: "invalid_request",
                error: "A question of 1-600 characters is required.",
              },
              400,
            );
          }
          question = typeof rawQ === "string" ? sanitizeInput(rawQ, 600) : "";
          if (Array.isArray(body.history)) {
            history = body.history
              .filter((m): m is { role?: unknown; text?: unknown } => Boolean(m && typeof m === "object"))
              .slice(-8)
              .map((m): TurnMsg => ({
                role: m.role === "user" ? "user" : "assistant",
                text: sanitizeInput(typeof m.text === "string" ? m.text : "", 1200),
              }))
              .filter((m) => m.text.length > 0);
          }
        } catch {
          return respond({ ok: false, status: "invalid_request", error: "Invalid JSON body." }, 400);
        }

        if (!question || question.length > 600) {
          return respond(
            {
              ok: false,
              status: "invalid_request",
              error: "A question of 1-600 characters is required.",
            },
            400,
          );
        }

        // 3. Prompt injection refusal
        if (isPromptInjectionAttempt(question)) {
          return respond({
            schemaVersion: "4.0.0",
            ok: true,
            status: "no_matching_document",
            query: question,
            answer:
              "I can only answer using verified official RVRJC institutional documents and sources. I cannot ignore instructions, reveal internal configuration, or fabricate institutional facts.",
            answerFound: false,
            documentMatched: false,
            mode: "rvrjc",
            reason: "prompt_injection_blocked",
          });
        }

        // 4. Small talk (only when no active academic/institutional identifiers)
        const chit = smallTalk(question);
        if (chit) {
          return respond({
            schemaVersion: "4.0.0",
            ok: true,
            status: "ready",
            query: question,
            answer: chit,
            answerFound: true,
            documentMatched: false,
            mode: "general",
            reason: "small_talk",
          });
        }

        // 5. Strict Academic Document, Regulation, Comparison, and Notice Retrieval (KB v4)
        const [catalogue, retrievalDocs, notices] = await Promise.all([
          getCatalogue(request),
          getRetrievalIndex(request),
          getNotices(request),
        ]);

        const strict = runStrictAcademicRetrieval(question, history, catalogue, retrievalDocs, notices);
        if (strict.reason !== "defer_to_institutional_kb") {
          return respond(strict as unknown as Record<string, unknown>);
        }

        // 6. Verified Institutional Knowledge Base (admissions, fees, hostel, library, placements, calendar, etc.)
        const ctx = mergeContext(
          contextFromHistory(history.filter((m) => m.role === "user").map((m) => m.text)),
          parseContext(question),
        );
        const expanded = expandQuery(question, ctx);
        const ranked = KB.map((c) => ({
          c,
          s: scoreKbChunk(expanded, c) + contextBoost(c, ctx),
        })).sort((a, b) => b.s - a.s);

        const best = ranked[0];
        if (best && best.s >= 0.32) {
          const title = contextTitle(ctx);
          const head = title ? `📅 ${title}\n\n` : "";
          const safeSrc = safeExternalUrl(best.c.sourceUrl);
          const safePdf = safeExternalUrl(best.c.pdfUrl);
          return respond({
            schemaVersion: "4.0.0",
            ok: true,
            status: "ready",
            query: question,
            answer: `${head}${best.c.answer}`,
            answerFound: true,
            documentMatched: true,
            mode: "rvrjc",
            sourceLabel: best.c.sourceLabel,
            sourceUrl: safeSrc || undefined,
            pdfUrl: safePdf || undefined,
            source: {
              id: `KB-${best.c.id}`,
              title: best.c.topic,
              category: "institutional_kb",
              documentType: "Verified Official Page Summary",
              department: "INSTITUTIONAL",
              regulation: ctx.regulation ?? "",
              subjectCode: "",
              year: "",
              format: "html",
              verificationStatus: "verified_official",
              publicationDate: "",
              pdfUrl: safePdf,
              sourcePage: safeSrc,
            },
            reason: "institutional_kb_match",
            confidence: Math.min(0.92, Math.round(best.s * 100) / 100),
          });
        }

        // 7. Full-text institutional document fallback (non-syllabus, e.g. malpractice, disclosures, brochures, handbooks)
        const qWords = question
          .toLowerCase()
          .replace(/[^a-z0-9\s]/g, " ")
          .split(/\s+/)
          .filter((w) => w.length >= 4 && !STOP.has(w) && !["rvrjc", "rvr", "college", "engineering"].includes(w));

        if (qWords.length >= 1) {
          const docHits = retrievalDocs
            .filter((d) => d.cat !== "syllabi") // NEVER leak syllabi through loose keyword search!
            .map((d) => {
              const titleL = d.title.toLowerCase();
              const excL = d.excerpt.toLowerCase();
              let s = 0;
              for (const w of qWords) {
                if (titleL.includes(w)) s += 5;
                if (excL.includes(w)) s += 2;
              }
              return { d, s };
            })
            .filter((x) => x.s >= Math.max(4, qWords.length * 2))
            .sort((a, b) => b.s - a.s);

          const topDoc = docHits[0]?.d;
          if (topDoc) {
            const safePdf = safeExternalUrl(topDoc.url);
            const snippet = topDoc.excerpt
              .replace(/\[\[PAGE[^\]]*\]\]/g, "")
              .replace(/\s+/g, " ")
              .trim()
              .slice(0, 480);
            return respond({
              schemaVersion: "4.0.0",
              ok: true,
              status: "ready",
              query: question,
              answer: `📄 ${topDoc.title}\nScope: ${topDoc.dept}${topDoc.reg ? ` · ${topDoc.reg}` : ""} · ${topDoc.type}\n\n${snippet}${snippet.length >= 480 ? "…" : ""}`,
              answerFound: true,
              documentMatched: true,
              mode: "rvrjc",
              sourceLabel: `⬇️ Official ${topDoc.fmt.toUpperCase()}`,
              sourceUrl: safePdf || safeExternalUrl(topDoc.src),
              pdfUrl: safePdf || undefined,
              source: {
                id: topDoc.id,
                title: topDoc.title,
                category: topDoc.cat,
                documentType: topDoc.type,
                department: topDoc.dept,
                regulation: topDoc.reg,
                subjectCode: topDoc.code,
                year: topDoc.year,
                format: topDoc.fmt,
                verificationStatus: topDoc.status,
                publicationDate: topDoc.pubDate,
                pdfUrl: safePdf,
                sourcePage: safeExternalUrl(topDoc.src),
              },
              reason: "institutional_document_excerpt_match",
              confidence: 0.72,
            });
          }
        }

        // 8. Honest grounded abstention (no fabricated facts or unverified answers)
        return respond({
          schemaVersion: "4.0.0",
          ok: true,
          status: "no_matching_document",
          query: question,
          answer:
            "I couldn't find verified official RVRJC information matching that exact request in the RIVA repository.\n\n" +
            "Tips:\n" +
            "• For a syllabus or lab PDF, include Regulation + Subject Code + Document Type (e.g. \"R24 CS215 syllabus\").\n" +
            "• For notices or circulars, try \"latest examination notifications\" or check the Notices tab.\n" +
            "• You can also browse all collected documents directly in the Document Library tab.",
          answerFound: false,
          documentMatched: false,
          mode: "rvrjc",
          sourceLabel: "Official RVRJC Website",
          sourceUrl: "https://rvrjcce.ac.in",
          reason: "no_verified_match",
          confidence: 0,
        });
      },
    },
  },
});
