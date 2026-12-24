import type { CatalogueItem, NoticeItem, RetrievalDoc } from "./riva-retrieval";

export type RivaStats = {
  generated_at_utc: string;
  kb_v4_sha256: string;
  historical_kb_v3_ref: string;
  historical_kb_v3_sha256: string;
  historical_kb_v3_status: string;
  total_discovered_candidates: number;
  total_catalogue_entries: number;
  available_unique_files: number;
  duplicates: number;
  broken_links: number;
  inaccessible: number;
  unavailable: number;
  privacy_excluded: number;
  parsed_usable_text: number;
  verified_official: number;
  downloaded_unverified_needs_review: number;
  ocr_used: number;
  notices_total: number;
  pages_visited: number;
  pages_ok: number;
  pages_failed: number;
  total_mb: number;
  by_department: Record<string, number>;
  by_regulation: Record<string, number>;
  by_category: Record<string, number>;
  by_file_format: Record<string, number>;
  by_verification_status: Record<string, number>;
};

let cachedCatalogue: CatalogueItem[] | null = null;
let cachedRetrieval: RetrievalDoc[] | null = null;
let cachedNotices: NoticeItem[] | null = null;
let cachedStats: RivaStats | null = null;

async function loadPublicJson<T>(request: Request, path: string): Promise<T | null> {
  // Primary: fetch from same-origin static assets (works in Netlify Functions, Cloudflare Workers, Vite preview/dev)
  try {
    const url = new URL(path, request.url);
    const res = await fetch(url.toString(), {
      headers: { Accept: "application/json" },
    });
    if (res.ok) {
      return (await res.json()) as T;
    }
  } catch {
    // Fall through to filesystem fallback for Node runtime / test harness
  }

  try {
    const fsMod = await import("node:fs/promises");
    const pathMod = await import("node:path");
    const filePath = pathMod.join(process.cwd(), "public", path.replace(/^\//, ""));
    const raw = await fsMod.readFile(filePath, "utf-8");
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export async function getCatalogue(request: Request): Promise<CatalogueItem[]> {
  if (cachedCatalogue) return cachedCatalogue;
  const data = await loadPublicJson<CatalogueItem[]>(request, "/data/catalogue.json");
  if (Array.isArray(data) && data.length > 0) {
    cachedCatalogue = data;
    return data;
  }
  return [];
}

export async function getRetrievalIndex(request: Request): Promise<RetrievalDoc[]> {
  if (cachedRetrieval) return cachedRetrieval;
  const data = await loadPublicJson<RetrievalDoc[]>(request, "/data/retrieval_index.json");
  if (Array.isArray(data) && data.length > 0) {
    cachedRetrieval = data;
    return data;
  }
  return [];
}

export async function getNotices(request: Request): Promise<NoticeItem[]> {
  if (cachedNotices) return cachedNotices;
  const data = await loadPublicJson<NoticeItem[]>(request, "/data/notices.json");
  if (Array.isArray(data) && data.length > 0) {
    cachedNotices = data;
    return data;
  }
  return [];
}

export async function getStats(request: Request): Promise<RivaStats | null> {
  if (cachedStats) return cachedStats;
  const data = await loadPublicJson<RivaStats>(request, "/data/stats.json");
  if (data && typeof data === "object") {
    cachedStats = data;
    return data;
  }
  return null;
}
