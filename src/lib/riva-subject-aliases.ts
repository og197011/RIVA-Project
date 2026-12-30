/**
 * RIVA Subject Alias & Identity Resolution Helper (Final Repair.7 — Phase 4)
 *
 * Prevents wrong-subject inheritance during subject switches (e.g. "DBMS Unit III"
 * right after "CS221 Unit I") and resolves unambiguous academic subject abbreviations
 * strictly within the matching regulation/department corpus.
 *
 * Zero hardcoded unit content. Zero invented documents.
 */

export type SubjectAliasDef = {
  key: string;
  patterns: RegExp[];
  titleTerms: string[];
  guardAgainstBranchContext?: boolean;
};

export const SUBJECT_ALIAS_DEFS: SubjectAliasDef[] = [
  {
    key: "rdbms",
    patterns: [/\brdbms\b/i, /\brelational\s+database\s+management(?:\s+systems?)?\b/i],
    titleTerms: ["relational database management"],
  },
  {
    key: "dbms",
    patterns: [/\bdbms\b/i, /\bdatabase\s+management(?:\s+systems?)?\b/i],
    titleTerms: ["database management"],
  },
  {
    key: "comp_stats",
    patterns: [/\bcomputational\s+statistics\b/i, /\bcomp\.?\s+stats?\b/i],
    titleTerms: ["computational statistics"],
  },
  {
    key: "os",
    patterns: [/\boperating\s+systems?\b/i, /\bos\b/i],
    titleTerms: ["operating system"],
    guardAgainstBranchContext: true,
  },
  {
    key: "ai",
    patterns: [/\bartificial\s+intelligence\b/i, /\bAI\b/],
    titleTerms: ["artificial intelligence"],
    guardAgainstBranchContext: true,
  },
  {
    key: "se",
    patterns: [/\bsoftware\s+engineering\b/i, /\bse\b/i],
    titleTerms: ["software engineering"],
    guardAgainstBranchContext: true,
  },
  {
    key: "daa",
    patterns: [/\bdaa\b/i, /\bdesign\s+and\s+analysis\s+of\s+algorithms\b/i],
    titleTerms: ["design and analysis of algorithms"],
  },
  {
    key: "dsa",
    patterns: [/\bdsa\b/i, /\bdata\s+structures\s+and\s+algorithms\b/i],
    titleTerms: ["data structures and algorithms"],
  },
  {
    key: "ds",
    patterns: [/\bdata\s+structures?\b/i],
    titleTerms: ["data structures"],
  },
  {
    key: "cn",
    patterns: [/\bcomputer\s+networks?\b/i, /\bcn\b/i],
    titleTerms: ["computer network"],
    guardAgainstBranchContext: true,
  },
  {
    key: "dld",
    patterns: [/\bdld\b/i, /\bdigital\s+logic\s+design\b/i],
    titleTerms: ["digital logic"],
  },
  {
    key: "de",
    patterns: [/\bdigital\s+electronics\b/i],
    titleTerms: ["digital electronics"],
  },
  {
    key: "coa",
    patterns: [/\bcoa\b/i, /\bcomputer\s+organization(?:\s+and\s+architecture)?\b/i],
    titleTerms: ["computer organization"],
  },
  {
    key: "toc",
    patterns: [/\btoc\b/i, /\btheory\s+of\s+computation\b/i],
    titleTerms: ["theory of computation"],
  },
  {
    key: "flat",
    patterns: [/\bflat\b/i, /\bformal\s+languages\s+and\s+automata\b/i],
    titleTerms: ["formal languages", "automata"],
  },
  {
    key: "cd",
    patterns: [/\bcompiler\s+design\b/i, /\bcompilers?\b/i],
    titleTerms: ["compiler design"],
  },
  {
    key: "wt",
    patterns: [/\bweb\s+technologies?\b/i, /\bwt\b/i],
    titleTerms: ["web technolog"],
    guardAgainstBranchContext: true,
  },
  {
    key: "ml",
    patterns: [/\bmachine\s+learning\b/i, /\bml\b/i],
    titleTerms: ["machine learning"],
    guardAgainstBranchContext: true,
  },
  {
    key: "dl",
    patterns: [/\bdeep\s+learning\b/i],
    titleTerms: ["deep learning"],
  },
  {
    key: "nlp",
    patterns: [/\bnlp\b/i, /\bnatural\s+language\s+processing\b/i],
    titleTerms: ["natural language processing"],
  },
  {
    key: "dip",
    patterns: [/\bdip\b/i, /\bdigital\s+image\s+processing\b/i],
    titleTerms: ["digital image processing"],
  },
  {
    key: "dsp",
    patterns: [/\bdsp\b/i, /\bdigital\s+signal\s+processing\b/i],
    titleTerms: ["digital signal processing"],
  },
  {
    key: "vlsi",
    patterns: [/\bvlsi\b/i],
    titleTerms: ["vlsi"],
  },
  {
    key: "oop",
    patterns: [/\boops?\b/i, /\bobject\s+oriented\s+programming\b/i],
    titleTerms: ["object oriented programming"],
  },
  {
    key: "pps",
    patterns: [/\bpps\b/i, /\bprogramming\s+for\s+problem\s+solving\b/i],
    titleTerms: ["programming for problem solving"],
  },
  {
    key: "uhv",
    patterns: [/\buhv\b/i, /\buniversal\s+human\s+values\b/i],
    titleTerms: ["universal human values"],
  },
  {
    key: "dms",
    patterns: [/\bdms\b/i, /\bdiscrete\s+math(?:ematical\s+structures|ematics)?\b/i],
    titleTerms: ["discrete mathematical"],
  },
  {
    key: "dti",
    patterns: [/\bdti\b/i, /\bdesign\s+thinking(?:\s+and\s+innovation)?\b/i],
    titleTerms: ["design thinking"],
  },
  {
    key: "evs",
    patterns: [/\bevs\b/i, /\benvironmental\s+science\b/i],
    titleTerms: ["environmental science"],
  },
  {
    key: "coi",
    patterns: [/\bconstitution\s+of\s+india\b/i],
    titleTerms: ["constitution of india"],
  },
  {
    key: "beee",
    patterns: [/\bbeee\b/i, /\bbasic\s+electrical\b/i],
    titleTerms: ["basic electrical"],
  },
  {
    key: "cns",
    patterns: [/\bcryptography(?:\s+and\s+network\s+security)?\b/i, /\bnetwork\s+security\b/i],
    titleTerms: ["cryptography"],
  },
  {
    key: "cc",
    patterns: [/\bcloud\s+computing\b/i],
    titleTerms: ["cloud computing"],
  },
  {
    key: "bd",
    patterns: [/\bbig\s+data\b/i],
    titleTerms: ["big data"],
  },
  {
    key: "iot",
    patterns: [/\binternet\s+of\s+things\b/i],
    titleTerms: ["internet of things"],
    guardAgainstBranchContext: true,
  },
  {
    key: "ps",
    patterns: [/\bprobability\s+and\s+statistics\b/i],
    titleTerms: ["probability and statistics"],
  },
  {
    key: "dm",
    patterns: [/\bdata\s+mining\b/i],
    titleTerms: ["data mining"],
  },
  {
    key: "dw",
    patterns: [/\bdata\s+warehous(?:e|ing)\b/i],
    titleTerms: ["data warehous"],
  },
  {
    key: "ss",
    patterns: [/\bsignals?\s+and\s+systems?\b/i],
    titleTerms: ["signals and systems"],
  },
  {
    key: "cs_ctrl",
    patterns: [/\bcontrol\s+systems?\b/i],
    titleTerms: ["control systems"],
  },
  {
    key: "thermo",
    patterns: [/\bthermodynamics\b/i],
    titleTerms: ["thermodynamics"],
  },
  {
    key: "fm",
    patterns: [/\bfluid\s+mechanics\b/i],
    titleTerms: ["fluid mechanics"],
  },
  {
    key: "som",
    patterns: [/\bstrength\s+of\s+materials\b/i, /\bsom\b/i],
    titleTerms: ["strength of materials"],
  },
];

export type DetectedSubjectAlias = {
  key: string;
  titleTerms: string[];
  rawMatch: string;
};

/**
 * Detects whether a query explicitly names a subject (via abbreviation or title),
 * guarding short tokens (`AI`, `OS`, `SE`, `ML`, `WT`, `CN`, `IoT`) against branch/semester phrases.
 */
export function detectSubjectAliasMention(rawQuery: string): DetectedSubjectAlias | null {
  const q = String(rawQuery ?? "").trim();
  if (!q) return null;
  const ql = q.toLowerCase();

  // Do NOT trigger on pure semester-catalogue queries like "R24 AI 4th sem subjects"
  const isSemListPhrase =
    /\b(?:[1-8](?:st|nd|rd|th)?\s*(?:sem|semester)|[1-4]-[12]|sem\s*[1-8])\s+(?:subjects?|labs?|courses?|papers?)\b/i.test(
      ql,
    ) || /\b(?:branch|dept|department)\b/i.test(ql);
  const hasSubjectCue =
    /\b(?:unit|units|u[1-6]|syllabus|topics?|headings?|subtopics?|outcomes?|objectives?|textbooks?|experiments?|credits?|periods?|ltp|pdf|lab)\b/i.test(
      ql,
    );

  // Exclude "AI & ML", "AI & DS", "AI and Data Science" branch names
  const masked = q
    .replace(/\bai\s*(?:&|and)\s*(?:ml|ds|data\s+science|machine\s+learning)\b/gi, " ")
    .replace(/\bdata\s+science\s+branch\b/gi, " ")
    .replace(/\b(?:b\.?\s?tech|m\.?\s?tech)\s+ai\b/gi, " ")
    .replace(
      /\br\s*\d{2}\s+ai\b(?!\s+(?:unit|u[1-6]|syllabus|topics?|headings?|subtopics?))/gi,
      " ",
    );

  for (const def of SUBJECT_ALIAS_DEFS) {
    if (def.guardAgainstBranchContext && isSemListPhrase && !hasSubjectCue) {
      continue;
    }
    for (const rx of def.patterns) {
      const m = masked.match(rx);
      if (m?.[0]) {
        // Extra safety for ultra-short abbreviations (`os`, `se`, `cn`, `wt`, `ml`, `ai`)
        if (def.guardAgainstBranchContext && m[0].length <= 3 && !hasSubjectCue) {
          continue;
        }
        return { key: def.key, titleTerms: def.titleTerms, rawMatch: m[0] };
      }
    }
  }
  return null;
}

export function doesAliasMatchTitle(alias: DetectedSubjectAlias, title: string): boolean {
  const tl = String(title ?? "").toLowerCase();
  if (!tl) return false;
  return alias.titleTerms.some((term) => tl.includes(term.toLowerCase()));
}

/**
 * Strips non-title request noise words (unit numbers, formatting directives, Tenglish words)
 * when matching a subject title inside `syllabus_structured.json`.
 */
export function isCorpusWideSyllabusQuery(rawQuery: string): boolean {
  const q = String(rawQuery ?? "")
    .toLowerCase()
    .trim();
  if (
    /\b(?:[a-z]{2,4}\s*-?\s*\d{3}[a-z]?|mc\s*-?\d{1,2})\b/i.test(q) ||
    /\b(?:unit|u)\s*[1-6iv]+\b/i.test(q)
  ) {
    return false;
  }
  return (
    (/\b(?:all|every|complete|entire)\b/.test(q) &&
      /\b(?:subjects?|syllabi|syllabus|courses?|knowledge\s+base|corpus|repository)\b/.test(q) &&
      /\b(?:unit\s+headings?|units?\s+and\s+headings?|unit[\s-]*wise|all\s+units?|headings?|parsed\s+units?|structure|subtopics?)\b/.test(
        q,
      )) ||
    /\b(?:complete|entire)\s+(?:syllabus\s+)?(?:knowledge\s+base|corpus)\b/.test(q)
  );
}
