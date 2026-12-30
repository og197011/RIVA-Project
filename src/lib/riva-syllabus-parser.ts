/**
 * RIVA Universal Syllabus Structure Recognition Engine (Final Repair.7 — Phase 2)
 *
 * Deterministically parses flat extracted unit text across the entire official
 * RVRJC syllabus corpus (`syllabus_structured.json` & `combined_subjects_index.json`)
 * into clean, verified hierarchies:
 *   Unit -> Main Headings[] -> Subtopics[] -> Nested Subtopics[]
 *
 * Zero subject-specific hardcoding. Zero fabricated topics.
 * Preserves original topic ordering and flags ambiguous seams honestly.
 */

export type SubtopicNode = {
  text: string;
  children?: string[] | undefined;
};

export type SyllabusSectionNode = {
  heading: string;
  subtopics: SubtopicNode[];
};

export type StructureKind =
  "dash_sections" | "colon_hierarchy" | "numbered_sections" | "flat_heading_items" | "unstructured";

export type ParsedUnitStructure = {
  unit: string;
  rawHeading: string;
  rawTopics: string;
  structureKind: StructureKind;
  sections: SyllabusSectionNode[];
  splitSeams: string[];
  ambiguities: string[];
};

export type UnitRenderMode =
  "hierarchy" | "headings_only" | "subtopics_only" | "table" | "numbered" | "bulleted";

// Genuine camelCase technical terms, brands, acronyms & algorithms that MUST NOT be split.
const PROTECTED_CAMEL_TERMS = new Set([
  "mysql",
  "nosql",
  "javascript",
  "typescript",
  "dataframe",
  "dataframes",
  "elevenlabs",
  "openai",
  "github",
  "gitlab",
  "latex",
  "hashmap",
  "hashtable",
  "hashtables",
  "hashset",
  "treemap",
  "treeset",
  "webgl",
  "opengl",
  "opencv",
  "directx",
  "mongodb",
  "postgresql",
  "dynamodb",
  "chromadb",
  "firebase",
  "autocad",
  "matlab",
  "simulink",
  "solidworks",
  "labview",
  "bionlp",
  "pytorch",
  "tensorflow",
  "numpy",
  "scipy",
  "geopandas",
  "scikitlearn",
  "jquery",
  "graphql",
  "restful",
  "devops",
  "linkedin",
  "youtube",
  "mapreduce",
  "pagerank",
  "bigquery",
  "wordpress",
  "quicksort",
  "mergesort",
  "heapsort",
  "bubblesort",
  "freertos",
  "netbeans",
  "powerpoint",
  "powerbi",
  "smartgrid",
  "fastapi",
  "nodejs",
  "reactjs",
  "vuejs",
  "nextjs",
  "micropython",
  "microservices",
  "softmax",
  "adaboost",
  "xgboost",
  "lightgbm",
  "resnet",
  "mobilenet",
  "deepmind",
  "bytecode",
  "codebase",
  "javafx",
  "cloudwatch",
  "database",
  "databases",
  "framework",
  "frameworks",
  "backend",
  "frontend",
  "fullstack",
  "middleware",
  "timestamp",
  "filesystem",
  "infosec",
  "fintech",
  "edtech",
  "agritech",
  "medtech",
  "wifi",
  "lora",
  "zigbee",
  "bluetooth",
  "hypertext",
  "multithread",
  "hypervisor",
  "metadata",
  "superset",
  "subset",
  "bitmap",
  "textbox",
  "checkbox",
  "combobox",
  "listbox",
  "keyvalue",
  "namespace",
  "callback",
  "deadlock",
  "starvation",
  "roundrobin",
  "linkedlist",
  "arraylist",
  "stringbuilder",
  "stringbuffer",
  "ecostruxure",
  "thingspeak",
  "arduinoide",
  "raspberrypi",
  "visualstudio",
  "onehot",
  "kmeans",
  "dbscan",
  "infogain",
  "huggingface",
  "langchain",
  "pinecone",
  "weaviate",
  "memcached",
  "fasttext",
  "word2vec",
  "doc2vec",
  "glove",
  "graphsage",
  "chatgpt",
  "deepseek",
  "codellama",
  "ecommerce",
  "elearning",
  "mhealth",
  "macos",
  "watchos",
  "nfet",
  "pfet",
  "nmos",
  "pmos",
  "bicmos",
  "finfet",
  "demux",
  "opamp",
  "flipflop",
  "flipflops",
  "ios",
  "vcpu",
  "mrna",
  "trna",
  "rrna",
  "knn",
  "photodiode",
  "biogas",
  "blockchain",
  "pseudocode",
  "flowchart",
  "flowcharts",
  "eigenvalue",
  "eigenvalues",
  "eigenvector",
  "eigenvectors",
  "polyline",
  "datatype",
  "datatypes",
  "bitstream",
  "checksum",
  "bandwidth",
  "throughput",
  "pipeline",
  "waveguide",
  "transceiver",
  "subspace",
  "dataframe",
  "datacenter",
  "worksheet",
  "stylesheet",
  "webview",
  "webservice",
  "webservices",
  "webserver",
  "webservers",
  "broadcast",
  "multicast",
  "unicast",
  "bitfield",
  "lookup",
  "rollback",
  "checkpoint",
  "savepoint",
  "viewpoint",
  "standalone",
  "opensource",
  "realworld",
  "crossplatform",
  "lifecycle",
  "roadmap",
  "usecase",
  "usecases",
  "testcase",
  "testcases",
  "edgecase",
  "workflow",
  "workflows",
  "playbook",
  "notebook",
  "notebooks",
  "workbook",
  "textbook",
  "handout",
  "benchmark",
  "benchmarks",
  "footprint",
  "feedback",
  "feedforward",
  "backprop",
  "backpropagation",
  "perceptron",
  "autodiff",
  "gradientboost",
  "randomforest",
  "decisiontree",
  "naivebayes",
  "softcomputing",
  "subquery",
  "subqueries",
  "bitmapped",
  "bytecode",
  "multivalued",
  "nonmonotonic",
  "nonvolatile",
  "semiconductor",
  "supercomputer",
  "microcontroller",
  "microprocessor",
  "cybersecurity",
  "cryptography",
  "virtualization",
  "containerization",
  "parallelization",
  "optimization",
  "serialization",
  "normalization",
  "denormalization",
  "generalization",
  "specialization",
  "aggregation",
  "encapsulation",
  "polymorphism",
  "abstraction",
  "inheritance",
  "asynchronous",
  "synchronous",
  "multithreading",
  "multiprocessing",
  "multitasking",
  "multiuser",
  "interprocess",
  "interrupt",
  "bootloader",
  "hyperparameter",
  "hyperparameters",
  "autoencoder",
  "autoencoders",
  "transformer",
  "transformers",
  "tokenization",
  "embeddings",
  "preprocessor",
  "compiler",
  "assembler",
  "interpreter",
  "debugger",
  "profiler",
  "transistor",
  "capacitor",
  "inductor",
  "resistor",
  "rectifier",
  "amplifier",
  "oscillator",
  "modulator",
  "demodulator",
  "multiplexer",
  "demultiplexer",
  "thermodynamics",
  "electrochemistry",
  "photochemistry",
  "nanomaterials",
  "bioinformatics",
  "biotechnology",
  "nanotechnology",
]);

// Words commonly ending a syllabus subtopic list before a concatenated PDF heading.
const SAFE_SEAM_LEFT_WORDS = new Set([
  "schemas",
  "schema",
  "models",
  "model",
  "design",
  "analysis",
  "theory",
  "systems",
  "system",
  "algorithms",
  "algorithm",
  "applications",
  "application",
  "properties",
  "methods",
  "method",
  "techniques",
  "technique",
  "functions",
  "function",
  "concepts",
  "concept",
  "principles",
  "principle",
  "basics",
  "introduction",
  "overview",
  "structures",
  "structure",
  "operations",
  "operation",
  "processes",
  "process",
  "mechanisms",
  "mechanism",
  "diagrams",
  "diagram",
  "charts",
  "chart",
  "tables",
  "table",
  "queries",
  "query",
  "forms",
  "form",
  "trees",
  "tree",
  "graphs",
  "graph",
  "networks",
  "network",
  "protocols",
  "protocol",
  "layers",
  "layer",
  "devices",
  "device",
  "circuits",
  "circuit",
  "signals",
  "signal",
  "materials",
  "material",
  "polymers",
  "polymer",
  "polymerization",
  "reactions",
  "reaction",
  "equations",
  "equation",
  "theorems",
  "theorem",
  "testing",
  "forecasting",
  "estimation",
  "correlation",
  "regression",
  "clustering",
  "classification",
  "learning",
  "mining",
  "processing",
  "computing",
  "programming",
  "security",
  "management",
  "control",
  "architecture",
  "organization",
  "implementation",
  "evaluation",
  "optimization",
  "problems",
  "problem",
  "constraints",
  "features",
  "attributes",
  "entities",
  "relations",
  "dependencies",
  "decomposition",
  "indexing",
  "hashing",
  "sorting",
  "searching",
  "scheduling",
  "deadlocks",
  "memory",
  "files",
  "storage",
  "transactions",
  "concurrency",
  "recovery",
  "energy",
  "power",
  "heat",
  "mass",
  "fluid",
  "flow",
  "stress",
  "strain",
  "cycles",
  "waves",
  "optics",
  "cells",
  "batteries",
  "corrosion",
  "water",
  "fuels",
  "standards",
  "tools",
  "metrics",
  "patterns",
  "examples",
  "case",
  "studies",
  "study",
  "ethics",
  "law",
  "rights",
  "duties",
  "values",
  "planning",
  "execution",
  "monitoring",
  "communication",
  "interfaces",
  "components",
  "modules",
  "units",
  "sensors",
  "actuators",
  "robots",
  "filters",
  "transforms",
  "series",
  "matrices",
  "vectors",
  "distributions",
  "probabilities",
  "probability",
  "sampling",
  "hypothesis",
  "inference",
  "validation",
  "verification",
  "maintenance",
  "deployment",
  "integration",
  "visualization",
  "rendering",
  "transformation",
  "transformations",
  "projection",
  "projections",
  "clipping",
  "shading",
  "compression",
  "coding",
  "encryption",
  "decryption",
  "authentication",
  "authorization",
  "routing",
  "switching",
  "modulation",
  "multiplexing",
  "amplifiers",
  "oscillators",
  "rectifiers",
  "converters",
  "motors",
  "generators",
  "transformers",
  "relays",
  "mechanics",
  "kinematics",
  "dynamics",
  "vibrations",
  "thermodynamics",
  "machining",
  "casting",
  "welding",
  "molding",
  "bearings",
  "gears",
  "shafts",
  "beams",
  "columns",
  "slabs",
  "foundations",
  "soils",
  "concrete",
  "steel",
  "bridges",
  "pavements",
  "highways",
  "hydrology",
  "irrigation",
  "sewage",
  "pollution",
  "control",
  "economics",
  "finance",
  "accounting",
  "marketing",
  "strategy",
  "leadership",
  "behavior",
  "behaviour",
  "innovation",
  "entrepreneurship",
  "quality",
  "reliability",
  "safety",
  "sustainability",
  "forecasting",
  "inventory",
  "logistics",
  "decisions",
  "decision",
  "games",
  "agents",
  "agent",
  "logic",
  "syntax",
  "semantics",
  "parsing",
  "grammars",
  "automata",
  "languages",
  "language",
  "compilers",
  "registers",
  "counters",
  "adders",
  "latches",
  "flipflops",
  "gates",
  "arrays",
  "pointers",
  "strings",
  "lists",
  "stacks",
  "queues",
  "heaps",
  "sets",
  "maps",
  "classes",
  "objects",
  "methods",
  "threads",
  "exceptions",
  "packages",
  "applets",
  "servlets",
  "cookies",
  "sessions",
  "schemas",
  "triggers",
  "views",
  "cursors",
  "indexes",
  "joins",
  "keys",
  "fds",
  "mvds",
  "1nf",
  "2nf",
  "3nf",
  "bcnf",
  "4nf",
  "5nf",
  "arima",
  "box",
  "jenkins",
  "pca",
  "lda",
  "svm",
  "ann",
  "cnn",
  "rnn",
  "lstm",
  "gan",
  "nlp",
  "iot",
  "vlsi",
  "dsp",
  "api",
  "apis",
  "rest",
  "json",
  "xml",
  "html",
  "css",
  "sql",
  "plsql",
  "ddl",
  "dml",
  "dcl",
  "tcl",
  "uml",
  "sdlc",
  "dfds",
  "cfd",
  "fea",
  "cad",
  "cam",
  "cim",
  "cnc",
  "plc",
  "scada",
  "hvac",
  "gps",
  "gis",
  "lidar",
  "radar",
  "sonar",
  "rfid",
  "nfc",
  "tcp",
  "udp",
  "ip",
  "http",
  "https",
  "dns",
  "ftp",
  "smtp",
  "ssh",
  "ssl",
  "tls",
  "aes",
  "rsa",
  "sha",
  "mac",
  "crc",
  "ecc",
  "ldpc",
  "ofdm",
  "mimo",
  "cdma",
  "tdma",
  "fdma",
  "pwm",
  "adc",
  "dac",
  "pll",
  "dsp",
  "fpga",
  "cpld",
  "asic",
  "soc",
  "hdl",
  "vhdl",
  "verilog",
  "cmos",
  "bjt",
  "mosfet",
  "igbt",
  "scr",
  "triac",
  "diac",
  "opamp",
]);

function normalizeRawUnitText(raw: string): { cleaned: string; splitSeams: string[] } {
  const splitSeams: string[] = [];
  let s = String(raw ?? "")
    .replace(/\r\n/g, "\n")
    .replace(/[ \t]+/g, " ")
    .trim();

  // 1) Fix missing spaces after commas/semicolons/colons ONLY between letters (never decimals/thousands/ratios)
  s = s.replace(/,([A-Za-z])/g, ", $1");
  s = s.replace(/;([A-Za-z])/g, "; $1");
  s = s.replace(/:([A-Za-z]{2,})/g, ": $1");

  // 2) Split genuine PDF-concatenated heading boundaries (e.g. "SchemasRelational" -> "Schemas\nRelational")
  //    Strictly gated by: not protected camelCase + left word is a recognized tail word (or >=5 chars ending in s/n/t/d/y/e)
  //    AND followed on the right by a capitalized phrase before " - " or ":" or another word!
  s = s.replace(/\b([a-z]{4,})([A-Z][a-z]{3,})\b/g, (full, left: string, right: string) => {
    const fullLower = full.toLowerCase();
    if (PROTECTED_CAMEL_TERMS.has(fullLower)) return full;
    if (SAFE_SEAM_LEFT_WORDS.has(left.toLowerCase())) {
      splitSeams.push(`${left}|${right}`);
      return `${left}\n${right}`;
    }
    return full;
  });

  // Also catch capitalized-word left side concatenated onto capitalized heading ("SchemasRelational", "ApplicationsElectrochemical")
  s = s.replace(/\b([A-Z][a-z]{4,})([A-Z][a-z]{3,})\b/g, (full, left: string, right: string) => {
    const fullLower = full.toLowerCase();
    if (PROTECTED_CAMEL_TERMS.has(fullLower)) return full;
    // Avoid splitting names like McDonald, DeMorgan, MacLeod, LaPlace, VanDer
    if (
      /^(?:Mc|Mac|De|Di|Du|La|Le|Van|Von|St|El|Al|Bi|Co|Re|Pre|Pro|Non|Sub|Inter|Multi|Trans|Micro|Macro|Hydro|Therm|Electro|Photo|Bio|Geo|Nano|Poly|Mono|Pseudo|Semi|Hyper|Super|Ultra|Meta|Mini|Maxi|Para|Auto|Tele|Cyber|Byte|Data|Code|Web|Net|Bit|Key|Doc|File|Text|Font|Grid|Map|Set|Row|Col|App|Dev|Ops|Sys|Sec|Log|Run|End|Top|New|Old|One|Two|All|Out|Off|For|Per|Via|Non)$/.test(
        left,
      )
    ) {
      return full;
    }
    if (SAFE_SEAM_LEFT_WORDS.has(left.toLowerCase())) {
      splitSeams.push(`${left}|${right}`);
      return `${left}\n${right}`;
    }
    return full;
  });

  // Also catch lowercase-letter tail word followed by dash-heading ("polymerizationPlastics -")
  s = s.replace(
    /\b([a-z]{4,})([A-Z][a-z]{3,})(?=\s+[-–—:]\s)/g,
    (full, left: string, right: string) => {
      if (PROTECTED_CAMEL_TERMS.has(full.toLowerCase())) return full;
      if (
        /^(?:with|from|into|that|this|over|under|between|using|about|their|other|which|where|when|also|only|both|each|such|than|then|after|before)$/.test(
          left.toLowerCase(),
        )
      ) {
        return full;
      }
      splitSeams.push(`${left}|${right}`);
      return `${left}\n${right}`;
    },
  );

  return { cleaned: s, splitSeams };
}

/** Splits a string by delimiter(s) ONLY at parenthesis depth 0. */
function splitTopLevel(text: string, sepRx: RegExp): string[] {
  const out: string[] = [];
  let buf = "";
  let depth = 0;
  let i = 0;
  while (i < text.length) {
    const ch = text[i]!;
    if (ch === "(" || ch === "[") {
      depth++;
      buf += ch;
      i++;
      continue;
    }
    if (ch === ")" || ch === "]") {
      depth = Math.max(0, depth - 1);
      buf += ch;
      i++;
      continue;
    }
    if (depth === 0) {
      const slice = text.slice(i);
      const m = slice.match(sepRx);
      if (m && m.index === 0 && m[0].length > 0) {
        const t = buf
          .trim()
          .replace(/[.;,\s]+$/, "")
          .trim();
        if (t) out.push(t);
        buf = "";
        i += m[0].length;
        continue;
      }
    }
    buf += ch;
    i++;
  }
  const tail = buf
    .trim()
    .replace(/[.;,\s]+$/, "")
    .trim();
  if (tail) out.push(tail);
  return out;
}

function capitalizeLeadingTopic(text: string): string {
  const t = text.trim();
  if (!t) return t;
  // Preserve acronyms or symbols like pH, e-mail, nMOS, iOS
  if (/^[a-z][A-Z]/.test(t) || /^[a-z]-/.test(t)) return t;
  return t[0]!.toUpperCase() + t.slice(1);
}

function cleanHeading(raw: string): string {
  return raw
    .trim()
    .replace(/^[\d]+\s*[.)]\s*/, "")
    .replace(/^[-–—•*:\s]+|[-–—:\s.,;]+$/g, "")
    .replace(/\b([A-Z][a-z]{3,})([A-Z][a-z]{3,})\b/g, (full, a: string, b: string) =>
      PROTECTED_CAMEL_TERMS.has(full.toLowerCase()) ? full : `${a} ${b}`,
    )
    .replace(/\s+/g, " ")
    .trim();
}

function isLikelyHeadingLabel(label: string): boolean {
  const h = cleanHeading(label);
  if (h.length < 3 || h.length > 90) return false;
  const words = h.split(/\s+/);
  if (words.length > 13) return false;
  // Reject trailing prepositions/articles/conjunctions (incomplete truncation like "Constraints, Removing")
  const lastW = words[words.length - 1]!.toLowerCase();
  if (/^(?:of|the|a|an|and|or|to|for|in|on|with|by|from|as|is|are|using|removing)$/.test(lastW)) {
    return false;
  }
  // Reject lowercase sentence starters
  if (/^[a-z]/.test(h) && !/^[a-z]-[A-Za-z]/.test(h)) return false;
  return true;
}

/** Splits comma/semicolon lists AND nested colon sub-headings (e.g. "ARIMA Models: Identification, Estimation and Forecasting"). */
function parseSubtopicList(rhs: string): SubtopicNode[] {
  const cleanRhs = rhs.trim().replace(/\.$/, "").trim();
  if (!cleanRhs) return [];

  // Prefer semicolon splitting if semicolons separate multiple major clauses
  const hasSemi = splitTopLevel(cleanRhs, /^;\s*/).length >= 2;
  const rawChunks = hasSemi ? splitTopLevel(cleanRhs, /^;\s*/) : splitTopLevel(cleanRhs, /^,\s*/);

  const nodes: SubtopicNode[] = [];
  for (let idx = 0; idx < rawChunks.length; idx++) {
    const chunk = rawChunks[idx]!.trim();
    if (!chunk) continue;

    // Detect inline nested heading inside the subtopic chunk: "ARIMA Models: Identification, Estimation and Forecasting"
    // Also consumes following comma-separated items belonging to that nested group when colon starts a multi-item sub-list!
    const nestedM = chunk.match(/^([A-Z][A-Za-z0-9 &/'()-]{2,42}?)\s*:\s*(.+)$/);
    if (nestedM?.[1] && nestedM[2] && isLikelyHeadingLabel(nestedM[1])) {
      const parentLabel = cleanHeading(nestedM[1]);
      const collected: string[] = [nestedM[2].trim()];
      // Consume subsequent chunks until sentence end or another colon/heading
      while (idx + 1 < rawChunks.length) {
        const nextChunk = rawChunks[idx + 1]!.trim();
        if (!nextChunk || /:\s/.test(nextChunk)) break;
        collected.push(nextChunk);
        idx++;
        if (/\.$/.test(nextChunk)) break;
      }
      const children: string[] = [];
      for (const col of collected) {
        const stripped = col.replace(/\.$/, "").trim();
        if (!stripped) continue;
        // Split "Identification, Estimation and Forecasting" cleanly when comma-list ends with "X and Y"
        const andTail = stripped.match(/^(.+?)\s+and\s+([A-Z][A-Za-z0-9 -]{2,35})$/);
        if (andTail?.[1] && andTail[2] && collected.length >= 2) {
          children.push(capitalizeLeadingTopic(andTail[1]));
          children.push(capitalizeLeadingTopic(andTail[2]));
        } else {
          children.push(capitalizeLeadingTopic(stripped));
        }
      }
      nodes.push({ text: parentLabel, children: children.length > 0 ? children : undefined });
      continue;
    }

    // Standard subtopic item (split on sentence break only if two unrelated items merged with ". ")
    const trimmed = chunk.replace(/\.$/, "").trim();
    if (trimmed) {
      nodes.push({ text: capitalizeLeadingTopic(trimmed) });
    }
  }

  return nodes;
}

/** Strategy 1: Dash-delimited main sections (e.g. DBMS "Heading - a, b, c \n Heading 2 - d, e, f"). */
function tryParseDashSections(cleaned: string): SyllabusSectionNode[] | null {
  // Split candidate blocks on newline or sentence boundary followed by "Capitalized Heading - ..."
  const blocks = cleaned
    .split(/\n+|(?<=[.;])\s+(?=[A-Z][A-Za-z0-9 &/'()-]{3,72}\s+[-–—]\s+)/)
    .map((b) => b.trim())
    .filter(Boolean);

  const sections: SyllabusSectionNode[] = [];
  let matchedDash = 0;

  for (const blk of blocks) {
    // Match first " - " / " – " / " — " separating a clean heading phrase from comma/semicolon topics
    const dm = blk.match(/^([A-Z][A-Za-z0-9 &/'(),-]{3,78}?)\s+[-–—]\s+(.+)$/);
    if (dm?.[1] && dm[2] && isLikelyHeadingLabel(dm[1]) && !dm[1].includes(",")) {
      const h = cleanHeading(dm[1]);
      // Guard against "Computational thinking pillars - decomposition, ..." inside a sentence that has an unseparated unit title prefix
      const words = h.split(/\s+/);
      if (words.length <= 10) {
        matchedDash++;
        sections.push({ heading: h, subtopics: parseSubtopicList(dm[2]) });
        continue;
      }
    }
    // Check if an unheaded prefix merged with a dash section like "Polymer Chemistry Introduction - monomer..."
    if (sections.length > 0 && blk.length >= 10) {
      // Append continuation items to the previous section (never drop content!)
      sections[sections.length - 1]!.subtopics.push(...parseSubtopicList(blk));
    } else if (blk.length >= 10) {
      return null;
    }
  }

  // Only accept Strategy 1 if at least one block cleanly matched `Heading - items`
  // AND there are >= 1 sections where >= 50% matched dash delimiter cleanly!
  if (matchedDash >= 1 && sections.length >= 1 && matchedDash >= Math.ceil(blocks.length * 0.5)) {
    return sections;
  }
  return null;
}

/** Strategy 2: Colon-delimited main sections (e.g. CS221 "Heading: a, b, c. Heading 2: d, Nested: e, f."). */
function tryParseColonSections(cleaned: string): SyllabusSectionNode[] | null {
  // Split at newline OR sentence boundary followed by "Heading:"
  const rawBlocks = cleaned
    .split(/\n+|(?<=[.;])\s+(?=[A-Z][A-Za-z0-9 &/'()-]{2,72}\s*:)/)
    .map((b) => b.trim())
    .filter(Boolean);

  const sections: SyllabusSectionNode[] = [];
  let matchedColon = 0;

  for (const blk of rawBlocks) {
    const cm = blk.match(/^([A-Z][A-Za-z0-9 &/'()-]{2,72}?)\s*:\s+(.+)$/);
    if (cm?.[1] && cm[2] && isLikelyHeadingLabel(cm[1])) {
      matchedColon++;
      sections.push({
        heading: cleanHeading(cm[1]),
        subtopics: parseSubtopicList(cm[2]),
      });
      continue;
    }
    if (sections.length > 0 && blk.length >= 4) {
      sections[sections.length - 1]!.subtopics.push(...parseSubtopicList(blk));
    } else {
      return null;
    }
  }

  if (matchedColon >= 1 && sections.length >= 1) {
    return sections;
  }
  return null;
}

/** Strategy 3: Numbered main sections (e.g. "1. Heading: ... 2. Heading: ..."). */
function tryParseNumberedSections(cleaned: string): SyllabusSectionNode[] | null {
  const parts = cleaned
    .split(/(?:^|\n|\s+)(?=\d{1,2}\.\s+[A-Z])/)
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length < 2) return null;

  const sections: SyllabusSectionNode[] = [];
  for (const part of parts) {
    const stripped = part.replace(/^\d{1,2}\.\s*/, "").trim();
    const cm = stripped.match(/^([A-Z][A-Za-z0-9 &/'()-]{2,72}?)\s*(?::|[-–—])\s+(.+)$/);
    if (cm?.[1] && cm[2] && isLikelyHeadingLabel(cm[1])) {
      sections.push({ heading: cleanHeading(cm[1]), subtopics: parseSubtopicList(cm[2]) });
    } else {
      const firstSentence = stripped.split(/(?<=[.;])\s+/)[0] ?? stripped;
      const rest = stripped.slice(firstSentence.length).trim();
      sections.push({
        heading: cleanHeading(firstSentence).slice(0, 90),
        subtopics: rest ? parseSubtopicList(rest) : [],
      });
    }
  }
  return sections.length >= 2 ? sections : null;
}

/**
 * Parses a single syllabus unit (`unit`, `heading`, `topics`) universally into
 * structured sections with main headings, subtopics, and nested subtopics.
 */
export function parseUnitStructure(input: {
  unit: string;
  heading?: string | undefined;
  topics?: string | undefined;
}): ParsedUnitStructure {
  const unitLabel =
    String(input.unit ?? "")
      .trim()
      .toUpperCase()
      .replace(/\s+/g, " ") || "UNIT";
  const rawHeading = String(input.heading ?? "").trim();
  const rawTopics = String(input.topics ?? "").trim();
  const ambiguities: string[] = [];

  if (!rawTopics && !rawHeading) {
    return {
      unit: unitLabel,
      rawHeading,
      rawTopics,
      structureKind: "unstructured",
      sections: [],
      splitSeams: [],
      ambiguities: ["empty_unit_text"],
    };
  }

  const { cleaned, splitSeams } = normalizeRawUnitText(rawTopics || rawHeading);
  if (splitSeams.length > 0) {
    ambiguities.push(`concatenated_seam_separated:${splitSeams.join(",")}`);
  }

  // Flag truncated raw headings (ending in dangling verbs/prepositions like "Removing")
  const rawHeadWords = rawHeading.split(/\s+/).filter(Boolean);
  if (
    rawHeadWords.length > 0 &&
    /^(?:removing|using|and|or|of|the|in|to|for|with)$/i.test(
      rawHeadWords[rawHeadWords.length - 1]!,
    )
  ) {
    ambiguities.push("raw_heading_truncated_reconstructed_from_topics");
  }

  // Prefer dash sections when a unit uses repeated "Heading - items" (like DBMS Unit III)
  // AND check colon sections (like CS221 Unit I) — pick whichever yields cleaner >= 2 distinct headings!
  const dashRes = tryParseDashSections(cleaned);
  const colonRes = tryParseColonSections(cleaned);
  const numRes = tryParseNumberedSections(cleaned);

  if (
    dashRes &&
    (!colonRes || dashRes.length > colonRes.length || dashRes.length >= 2) &&
    dashRes.every((s) => s.subtopics.length > 0)
  ) {
    return {
      unit: unitLabel,
      rawHeading,
      rawTopics,
      structureKind: "dash_sections",
      sections: dashRes,
      splitSeams,
      ambiguities,
    };
  }

  if (colonRes && colonRes.length >= 1) {
    return {
      unit: unitLabel,
      rawHeading,
      rawTopics,
      structureKind: "colon_hierarchy",
      sections: colonRes,
      splitSeams,
      ambiguities,
    };
  }

  if (numRes && numRes.length >= 2) {
    return {
      unit: unitLabel,
      rawHeading,
      rawTopics,
      structureKind: "numbered_sections",
      sections: numRes,
      splitSeams,
      ambiguities,
    };
  }

  if (dashRes && dashRes.length >= 1) {
    return {
      unit: unitLabel,
      rawHeading,
      rawTopics,
      structureKind: "dash_sections",
      sections: dashRes,
      splitSeams,
      ambiguities,
    };
  }

  // Strategy 4: Fallback — preserve clean heading + NEVER chop `cleaned` mid-word!
  // In syllabus_structured.json, `rawHeading` is often truncated at ~85 chars with no delimiter.
  const rawMatchesPrefix =
    Boolean(rawHeading) && cleaned.toLowerCase().startsWith(rawHeading.toLowerCase());
  const nextCharAfterRaw = rawMatchesPrefix ? (cleaned[rawHeading.length] ?? "") : "";
  const rawIsCompletePrefix =
    rawMatchesPrefix &&
    (rawHeading.length >= cleaned.length || /[\s:.;–—\n-]/.test(nextCharAfterRaw));
  const firstClause = cleanHeading(cleaned.split(/[:.;\n]/)[0] ?? unitLabel);
  // Mathematical zero-loss invariant: NEVER slice `rawHeading.length` off `cleaned` unless
  // `safeShortHeading` actually preserves `rawHeading` verbatim!
  const cleanedRawHeading = rawHeading ? cleanHeading(rawHeading) : "";
  const usedRawHeading =
    rawIsCompletePrefix &&
    Boolean(cleanedRawHeading) &&
    cleanedRawHeading.length <= 65 &&
    isLikelyHeadingLabel(rawHeading);
  const safeShortHeading = usedRawHeading
    ? cleanedRawHeading
    : firstClause.length > 0 && firstClause.length <= 65 && isLikelyHeadingLabel(firstClause)
      ? firstClause
      : unitLabel;
  const body =
    usedRawHeading && rawHeading && cleaned.length > rawHeading.length
      ? cleaned
          .slice(rawHeading.length)
          .replace(/^[\s:–—-]+/, "")
          .trim()
      : cleaned;
  const fallbackHeading = safeShortHeading;
  const items = body ? parseSubtopicList(body) : [];
  if (items.length === 0 && rawTopics.length > 140) {
    ambiguities.push("unstructured_long_unit_paragraph");
  } else if (items.length === 1 && items[0]!.text.length > 160) {
    ambiguities.push("single_long_topic_review_recommended");
  }

  return {
    unit: unitLabel,
    rawHeading,
    rawTopics,
    structureKind: items.length > 0 ? "flat_heading_items" : "unstructured",
    sections: [{ heading: fallbackHeading || unitLabel, subtopics: items }],
    splitSeams,
    ambiguities,
  };
}

export type FormatUnitOptions = {
  mode?: UnitRenderMode | undefined;
  listStyle?: "numbered" | "bulleted" | undefined;
  exactHeadingCount?: number | undefined;
  exactItemCount?: number | undefined;
  boldHeadings?: boolean | undefined;
};

function flattenSubtopics(subtopics: SubtopicNode[]): Array<{ text: string; depth: number }> {
  const out: Array<{ text: string; depth: number }> = [];
  for (const st of subtopics) {
    out.push({ text: st.text, depth: 0 });
    for (const ch of st.children ?? []) {
      out.push({ text: ch, depth: 1 });
    }
  }
  return out;
}

export function formatParsedUnit(
  parsed: ParsedUnitStructure,
  opts: FormatUnitOptions = {},
): string {
  const mode = opts.mode ?? "hierarchy";
  const bold = opts.boldHeadings !== false;
  const sections = opts.exactHeadingCount
    ? parsed.sections.slice(0, opts.exactHeadingCount)
    : parsed.sections;

  if (sections.length === 0) {
    return `${parsed.unit}\n${parsed.rawTopics || parsed.rawHeading}`;
  }

  if (mode === "headings_only") {
    const lines: string[] = [parsed.unit, ""];
    sections.forEach((sec, idx) => {
      const label = `${idx + 1}. ${sec.heading}`;
      lines.push(bold ? `**${label}**` : label);
    });
    if (opts.exactHeadingCount && parsed.sections.length < opts.exactHeadingCount) {
      lines.push(
        "",
        `Note: Only ${parsed.sections.length} distinct main heading${parsed.sections.length === 1 ? "" : "s"} appear in the official extracted text for ${parsed.unit}.`,
      );
    }
    return lines.join("\n");
  }

  if (mode === "subtopics_only") {
    const flat = sections.flatMap((s) => flattenSubtopics(s.subtopics));
    const limited = opts.exactItemCount ? flat.slice(0, opts.exactItemCount) : flat;
    const lines: string[] = [parsed.unit, ""];
    if (opts.listStyle === "numbered") {
      limited.forEach((item, idx) => {
        lines.push(`${idx + 1}. ${item.text}`);
      });
    } else {
      for (const item of limited) {
        lines.push(item.depth === 1 ? `  - ${item.text}` : `- ${item.text}`);
      }
    }
    if (opts.exactItemCount && flat.length < opts.exactItemCount) {
      lines.push(
        "",
        `Note: Only ${flat.length} distinct subtopic${flat.length === 1 ? "" : "s"} appear in the official extracted text for ${parsed.unit}.`,
      );
    }
    return lines.join("\n");
  }

  if (mode === "table") {
    const lines: string[] = [parsed.unit, "", "| Main Heading | Subtopics |", "|---|---|"];
    for (const sec of sections) {
      const subText = sec.subtopics
        .map((st) =>
          st.children && st.children.length > 0
            ? `${st.text} (${st.children.join(", ")})`
            : st.text,
        )
        .join("; ")
        .replace(/\|/g, "/");
      const hCell = sec.heading.replace(/\|/g, "/");
      lines.push(`| ${bold ? `**${hCell}**` : hCell} | ${subText || "—"} |`);
    }
    return lines.join("\n");
  }

  if (mode === "numbered") {
    const flat = sections.flatMap((s) => flattenSubtopics(s.subtopics));
    const limited = opts.exactItemCount ? flat.slice(0, opts.exactItemCount) : flat;
    const lines: string[] = [parsed.unit, ""];
    limited.forEach((item, idx) => {
      lines.push(`${idx + 1}. ${item.text}`);
    });
    return lines.join("\n");
  }

  if (mode === "bulleted") {
    const lines: string[] = [parsed.unit, ""];
    for (const sec of sections) {
      lines.push(bold ? `- **${sec.heading}**` : `- ${sec.heading}`);
      for (const st of sec.subtopics) {
        lines.push(`  - ${st.text}`);
        for (const ch of st.children ?? []) {
          lines.push(`    - ${ch}`);
        }
      }
    }
    return lines.join("\n");
  }

  // Default: crisp "hierarchy" presentation matching Repair.7 Phase 2.4 reference!
  const lines: string[] = [parsed.unit];
  sections.forEach((sec, idx) => {
    lines.push("");
    const hLine = `${idx + 1}. ${sec.heading}`;
    lines.push(bold ? `**${hLine}**` : hLine);
    for (const st of sec.subtopics) {
      lines.push(`- ${st.text}`);
      for (const ch of st.children ?? []) {
        lines.push(`  - ${ch}`);
      }
    }
  });
  if (opts.exactHeadingCount && parsed.sections.length < opts.exactHeadingCount) {
    lines.push(
      "",
      `Note: Only ${parsed.sections.length} distinct main heading${parsed.sections.length === 1 ? "" : "s"} appear in the official extracted text for ${parsed.unit}.`,
    );
  }
  return lines.join("\n");
}
