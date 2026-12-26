/**
 * RIVA Regulation-Aware Student Calculators (Isomorphic Pure TypeScript)
 *
 * Strictly zero JSON dataset imports and zero Node-only imports so this module
 * is safely shared by client UI components and server/test verification.
 *
 * Every output is transparently marked as an estimate with step-by-step
 * calculations and verified RVRJC regulation clause citations.
 */

export type CalcRegulationId =
  | "R26_BTECH"
  | "R24_BTECH"
  | "R24_BBA"
  | "R20_BTECH"
  | "R18_BTECH"
  | "R16_BTECH"
  | "R12_BTECH"
  | "R25_PG"
  | "R21_PG"
  | "R20_MCA"
  | "R17_PG";

export type CalcStep = {
  label: string;
  formula: string;
  result: string;
};

export type CalcResult<T> = {
  regulation: CalcRegulationId;
  value: T;
  steps: CalcStep[];
  clauseCitations: string[];
  warnings: string[];
  disclaimer: "Estimate only — not an official R.V.R. & J.C. College of Engineering record.";
};

export const CALC_DISCLAIMER =
  "Estimate only — not an official R.V.R. & J.C. College of Engineering record." as const;

export type GradeBand = {
  grade: string;
  points: number;
  minMarks: number;
  maxMarks: number;
  label: string;
};

export type CieSchemeKind =
  | "R26_BTECH"
  | "R24_BTECH"
  | "R24_BBA"
  | "R20_BTECH"
  | "R18_R16_BTECH"
  | "R25_R21_PG"
  | "R20_MCA_R17_PG"
  | "R12_BTECH";

export type RegulationCalcSpec = {
  id: CalcRegulationId;
  label: string;
  programmeLevel: "UG" | "PG";
  failGrade: string;
  totalPassPct: number;
  theorySeePassPct: number;
  practicalSeePassPct: number;
  cieMax: number;
  seeMax: number;
  cieScheme: CieSchemeKind;
  minCieEligibilityPct: number;
  regularCredits: number;
  lateralCredits: number | null;
  honorsMinorExtraCredits: number | null;
  creditRangeNote?: string | undefined;
  cgpaConversionKind: "minus_half_x10" | "times_9_25" | "unsupported_r12" | "r25_typo_warning";
  perSubjectAttendanceMinPct: number | null;
  aggregateAttendanceMinPct: number;
  condonationFloorPct: number;
  hasAttendanceSessionalMarks: boolean;
  gradeBands: GradeBand[];
  citations: {
    grading: string;
    cgpaConversion: string;
    cie: string;
    pass: string;
    attendance: string;
    credits: string;
  };
};

const STANDARD_10PT_F: GradeBand[] = [
  { grade: "A+", points: 10, minMarks: 90, maxMarks: 100, label: "Outstanding (>=90)" },
  { grade: "A", points: 9, minMarks: 80, maxMarks: 89.99, label: "Excellent (80-<90)" },
  { grade: "B", points: 8, minMarks: 70, maxMarks: 79.99, label: "Very Good (70-<80)" },
  { grade: "C", points: 7, minMarks: 60, maxMarks: 69.99, label: "Good (60-<70)" },
  { grade: "D", points: 6, minMarks: 50, maxMarks: 59.99, label: "Fair (50-<60)" },
  { grade: "E", points: 5, minMarks: 40, maxMarks: 49.99, label: "Satisfactory (40-<50)" },
  { grade: "F", points: 0, minMarks: 0, maxMarks: 39.99, label: "Fail (<40)" },
];

const R26_BANDS: GradeBand[] = [
  { grade: "A+", points: 10, minMarks: 90, maxMarks: 100, label: "Outstanding (>=90)" },
  { grade: "A", points: 9, minMarks: 80, maxMarks: 89.99, label: "Excellent (80-<90)" },
  { grade: "B", points: 8, minMarks: 70, maxMarks: 79.99, label: "Very Good (70-<80)" },
  { grade: "C", points: 7, minMarks: 60, maxMarks: 69.99, label: "Good (60-<70)" },
  { grade: "D", points: 6, minMarks: 50, maxMarks: 59.99, label: "Fair (50-<60)" },
  { grade: "E", points: 5, minMarks: 40, maxMarks: 49.99, label: "Pass (40-<50)" },
  { grade: "U", points: 0, minMarks: 0, maxMarks: 39.99, label: "Unsatisfactory (<40)" },
];

const R18_BANDS: GradeBand[] = [
  { grade: "O", points: 10, minMarks: 90, maxMarks: 100, label: "Outstanding (>=90)" },
  { grade: "A+", points: 9, minMarks: 80, maxMarks: 89.99, label: "Excellent (80-<90)" },
  { grade: "A", points: 8, minMarks: 70, maxMarks: 79.99, label: "Very Good (70-<80)" },
  { grade: "B+", points: 7, minMarks: 60, maxMarks: 69.99, label: "Good (60-<70)" },
  { grade: "B", points: 6, minMarks: 50, maxMarks: 59.99, label: "Above Average (50-<60)" },
  { grade: "C", points: 5, minMarks: 40, maxMarks: 49.99, label: "Average / Pass (40-<50)" },
  { grade: "F", points: 0, minMarks: 0, maxMarks: 39.99, label: "Fail (<40)" },
];

const R16_BANDS: GradeBand[] = [
  { grade: "S", points: 10, minMarks: 90, maxMarks: 100, label: "Superior (>=90)" },
  { grade: "A", points: 9, minMarks: 80, maxMarks: 89.99, label: "Excellent (80-<90)" },
  { grade: "B", points: 8, minMarks: 70, maxMarks: 79.99, label: "Very Good (70-<80)" },
  { grade: "C", points: 7, minMarks: 60, maxMarks: 69.99, label: "Good (60-<70)" },
  { grade: "D", points: 6, minMarks: 50, maxMarks: 59.99, label: "Fair (50-<60)" },
  { grade: "E", points: 5, minMarks: 40, maxMarks: 49.99, label: "Pass (40-<50)" },
  { grade: "F", points: 0, minMarks: 0, maxMarks: 39.99, label: "Fail (<40)" },
];

const R12_BANDS: GradeBand[] = [
  { grade: "S", points: 10, minMarks: 85, maxMarks: 100, label: "Superior (>=85)" },
  { grade: "A", points: 9, minMarks: 75, maxMarks: 84.99, label: "Excellent (75-84)" },
  { grade: "B", points: 8, minMarks: 65, maxMarks: 74.99, label: "Very Good (65-74)" },
  { grade: "C", points: 7, minMarks: 55, maxMarks: 64.99, label: "Good (55-64)" },
  { grade: "D", points: 6, minMarks: 45, maxMarks: 54.99, label: "Fair (45-54)" },
  { grade: "E", points: 5, minMarks: 40, maxMarks: 44.99, label: "Pass (40-44)" },
  { grade: "F", points: 0, minMarks: 0, maxMarks: 39.99, label: "Fail (<=39)" },
];

const PG_A_PLUS_BANDS: GradeBand[] = [
  { grade: "A+", points: 10, minMarks: 90, maxMarks: 100, label: "Outstanding (>=90)" },
  { grade: "A", points: 9, minMarks: 80, maxMarks: 89.99, label: "Excellent (80-<90)" },
  { grade: "B", points: 8, minMarks: 70, maxMarks: 79.99, label: "Very Good (70-<80)" },
  { grade: "C", points: 7, minMarks: 60, maxMarks: 69.99, label: "Good (60-<70)" },
  { grade: "D", points: 6, minMarks: 55, maxMarks: 59.99, label: "Fair (55-<60)" },
  { grade: "E", points: 5, minMarks: 50, maxMarks: 54.99, label: "Pass (50-<55)" },
  { grade: "F", points: 0, minMarks: 0, maxMarks: 49.99, label: "Fail (<50)" },
];

const PG_O_BANDS: GradeBand[] = [
  { grade: "O", points: 10, minMarks: 90, maxMarks: 100, label: "Outstanding (>=90)" },
  { grade: "A", points: 9, minMarks: 80, maxMarks: 89.99, label: "Excellent (80-<90)" },
  { grade: "B", points: 8, minMarks: 70, maxMarks: 79.99, label: "Very Good (70-<80)" },
  { grade: "C", points: 7, minMarks: 60, maxMarks: 69.99, label: "Good (60-<70)" },
  { grade: "D", points: 6, minMarks: 55, maxMarks: 59.99, label: "Fair (55-<60)" },
  { grade: "E", points: 5, minMarks: 50, maxMarks: 54.99, label: "Pass (50-<55)" },
  { grade: "F", points: 0, minMarks: 0, maxMarks: 49.99, label: "Fail (<50)" },
];

export const REGULATION_SPECS: Record<CalcRegulationId, RegulationCalcSpec> = {
  R26_BTECH: {
    id: "R26_BTECH",
    label: "R26 B.Tech (UG)",
    programmeLevel: "UG",
    failGrade: "U",
    totalPassPct: 40,
    theorySeePassPct: 35,
    practicalSeePassPct: 50,
    cieMax: 40,
    seeMax: 60,
    cieScheme: "R26_BTECH",
    minCieEligibilityPct: 50,
    regularCredits: 160,
    lateralCredits: 120,
    honorsMinorExtraCredits: 20,
    cgpaConversionKind: "minus_half_x10",
    perSubjectAttendanceMinPct: null,
    aggregateAttendanceMinPct: 75,
    condonationFloorPct: 65,
    hasAttendanceSessionalMarks: true,
    gradeBands: R26_BANDS,
    citations: {
      grading: "R26 B.Tech Cl. 18.1, 18.2, 18.5",
      cgpaConversion: "R26 B.Tech Cl. 18.9",
      cie: "R26 B.Tech Cl. 7.2, 8, 10.3",
      pass: "R26 B.Tech Cl. 17",
      attendance: "R26 B.Tech Cl. 7.1, 7.2, 7.3",
      credits: "R26 B.Tech Cl. 15.1, 23 (160 Regular / 120 LE + 20 Honors/Minor)",
    },
  },
  R24_BTECH: {
    id: "R24_BTECH",
    label: "R24 B.Tech (UG)",
    programmeLevel: "UG",
    failGrade: "F",
    totalPassPct: 40,
    theorySeePassPct: 35,
    practicalSeePassPct: 50,
    cieMax: 30,
    seeMax: 70,
    cieScheme: "R24_BTECH",
    minCieEligibilityPct: 50,
    regularCredits: 160,
    lateralCredits: 120,
    honorsMinorExtraCredits: 20,
    cgpaConversionKind: "minus_half_x10",
    perSubjectAttendanceMinPct: null,
    aggregateAttendanceMinPct: 75,
    condonationFloorPct: 65,
    hasAttendanceSessionalMarks: true,
    gradeBands: STANDARD_10PT_F,
    citations: {
      grading: "R24 B.Tech Cl. 18.1, 18.2, 18.5",
      cgpaConversion: "R24 B.Tech Cl. 18.9",
      cie: "R24 B.Tech Cl. 7.2, 8a(i)",
      pass: "R24 B.Tech Cl. 17",
      attendance: "R24 B.Tech Cl. 7.1, 7.2, 7.3",
      credits: "R24 B.Tech Cl. 15.1, 23 (160 Regular / 120 LE + 20 Honors/Minor)",
    },
  },
  R24_BBA: {
    id: "R24_BBA",
    label: "R24 BBA (UG)",
    programmeLevel: "UG",
    failGrade: "F",
    totalPassPct: 40,
    theorySeePassPct: 35,
    practicalSeePassPct: 50,
    cieMax: 30,
    seeMax: 70,
    cieScheme: "R24_BBA",
    minCieEligibilityPct: 50,
    regularCredits: 120,
    lateralCredits: null,
    honorsMinorExtraCredits: null,
    cgpaConversionKind: "minus_half_x10",
    perSubjectAttendanceMinPct: null,
    aggregateAttendanceMinPct: 75,
    condonationFloorPct: 65,
    hasAttendanceSessionalMarks: true,
    gradeBands: STANDARD_10PT_F,
    citations: {
      grading: "R24 BBA Cl. 14.1, 14.2, 14.5",
      cgpaConversion: "R24 BBA Cl. 14.8",
      cie: "R24 BBA Cl. 7.2, 8",
      pass: "R24 BBA Cl. 13",
      attendance: "R24 BBA Cl. 7.1, 7.2, 7.3",
      credits: "R24 BBA Cl. 19.4 (120 Credits)",
    },
  },
  R20_BTECH: {
    id: "R20_BTECH",
    label: "R20 B.Tech (UG)",
    programmeLevel: "UG",
    failGrade: "F",
    totalPassPct: 40,
    theorySeePassPct: 35,
    practicalSeePassPct: 50,
    cieMax: 30,
    seeMax: 70,
    cieScheme: "R20_BTECH",
    minCieEligibilityPct: 50,
    regularCredits: 160,
    lateralCredits: 121,
    honorsMinorExtraCredits: 20,
    cgpaConversionKind: "minus_half_x10",
    perSubjectAttendanceMinPct: 50,
    aggregateAttendanceMinPct: 75,
    condonationFloorPct: 65,
    hasAttendanceSessionalMarks: true,
    gradeBands: STANDARD_10PT_F,
    citations: {
      grading: "R20 B.Tech Cl. 12.1, 12.2",
      cgpaConversion: "R20 B.Tech Cl. 12.6",
      cie: "R20 B.Tech Cl. 6.1, 6.2, 8.2",
      pass: "R20 B.Tech Cl. 11",
      attendance: "R20 B.Tech Cl. 8.1, 8.2, 8.3, 8.5",
      credits: "R20 B.Tech Cl. 5.1, 5.3.1 (160 Regular / 121 LE + 20 Honors/Minor)",
    },
  },
  R18_BTECH: {
    id: "R18_BTECH",
    label: "R18 B.Tech (UG)",
    programmeLevel: "UG",
    failGrade: "F",
    totalPassPct: 40,
    theorySeePassPct: 35,
    practicalSeePassPct: 50,
    cieMax: 40,
    seeMax: 60,
    cieScheme: "R18_R16_BTECH",
    minCieEligibilityPct: 50,
    regularCredits: 160,
    lateralCredits: 122,
    honorsMinorExtraCredits: null,
    cgpaConversionKind: "times_9_25",
    perSubjectAttendanceMinPct: null,
    aggregateAttendanceMinPct: 75,
    condonationFloorPct: 65,
    hasAttendanceSessionalMarks: true,
    gradeBands: R18_BANDS,
    citations: {
      grading: "R18 B.Tech Cl. 12.2",
      cgpaConversion: "R18 B.Tech Cl. 12.7 (9.25 x CGPA)",
      cie: "R18 B.Tech Cl. 6.1, 6.2, 8.2",
      pass: "R18 B.Tech Cl. 11",
      attendance: "R18 B.Tech Cl. 8.1, 8.2, 8.3",
      credits: "R18 B.Tech Cl. 5.1 (160 Regular / 122 LE)",
    },
  },
  R16_BTECH: {
    id: "R16_BTECH",
    label: "R16 B.Tech (UG)",
    programmeLevel: "UG",
    failGrade: "F",
    totalPassPct: 40,
    theorySeePassPct: 35,
    practicalSeePassPct: 50,
    cieMax: 40,
    seeMax: 60,
    cieScheme: "R18_R16_BTECH",
    minCieEligibilityPct: 50,
    regularCredits: 160,
    lateralCredits: null,
    honorsMinorExtraCredits: null,
    creditRangeNote:
      "Booklet internal conflict: Cl. 5.1 states 189 credits while Cl. 12.1 states 160 credits.",
    cgpaConversionKind: "times_9_25",
    perSubjectAttendanceMinPct: null,
    aggregateAttendanceMinPct: 75,
    condonationFloorPct: 65,
    hasAttendanceSessionalMarks: true,
    gradeBands: R16_BANDS,
    citations: {
      grading: "R16 B.Tech Cl. 12.2",
      cgpaConversion: "R16 B.Tech Cl. 12.7 (9.25 x CGPA)",
      cie: "R16 B.Tech Cl. 6.1, 6.2, 8.2",
      pass: "R16 B.Tech Cl. 11",
      attendance: "R16 B.Tech Cl. 8.1, 8.2, 8.3",
      credits: "R16 B.Tech Cl. 5.1 (189) vs Cl. 12.1 (160)",
    },
  },
  R12_BTECH: {
    id: "R12_BTECH",
    label: "R12 B.Tech (UG)",
    programmeLevel: "UG",
    failGrade: "F",
    totalPassPct: 40,
    theorySeePassPct: 35,
    practicalSeePassPct: 50,
    cieMax: 40,
    seeMax: 60,
    cieScheme: "R12_BTECH",
    minCieEligibilityPct: 50,
    regularCredits: 220,
    lateralCredits: null,
    honorsMinorExtraCredits: null,
    creditRangeNote: "R12 B.Tech Cl. 11.0 specifies 218-224 total credits across 4 years.",
    cgpaConversionKind: "unsupported_r12",
    perSubjectAttendanceMinPct: null,
    aggregateAttendanceMinPct: 75,
    condonationFloorPct: 65,
    hasAttendanceSessionalMarks: true,
    gradeBands: R12_BANDS,
    citations: {
      grading: "R12 B.Tech Cl. 11.1",
      cgpaConversion: "Not published in R12 B.Tech Regulations booklet",
      cie: "R12 B.Tech Cl. 5.1, 5.2, 7.2",
      pass: "R12 B.Tech Cl. 10.0",
      attendance: "R12 B.Tech Cl. 7.1, 7.2, 7.3",
      credits: "R12 B.Tech Cl. 11.0 (218-224 Credits)",
    },
  },
  R25_PG: {
    id: "R25_PG",
    label: "R25 PG (M.Tech / MBA / MCA)",
    programmeLevel: "PG",
    failGrade: "F",
    totalPassPct: 50,
    theorySeePassPct: 40,
    practicalSeePassPct: 50,
    cieMax: 40,
    seeMax: 60,
    cieScheme: "R25_R21_PG",
    minCieEligibilityPct: 50,
    regularCredits: 68,
    lateralCredits: null,
    honorsMinorExtraCredits: null,
    creditRangeNote:
      "R25 M.Tech: 68 credits (Cl. 5.1); R25 MBA: 108 credits (Cl. 4.1); R25 MCA: 82 credits (Cl. 4.1).",
    cgpaConversionKind: "r25_typo_warning",
    perSubjectAttendanceMinPct: null,
    aggregateAttendanceMinPct: 75,
    condonationFloorPct: 65,
    hasAttendanceSessionalMarks: false,
    gradeBands: PG_A_PLUS_BANDS,
    citations: {
      grading: "R25 PG Cl. 10.1 (MCA/MBA) / Cl. 11.1 (M.Tech)",
      cgpaConversion: "R25 PG Cl. 10.5 (MCA/MBA) / Cl. 11.5 (M.Tech)",
      cie: "R25 PG Cl. 7.2-7.4 (MCA/MBA) / Cl. 8.2-8.4 (M.Tech)",
      pass: "R25 PG Cl. 9 (MCA/MBA) / Cl. 10 (M.Tech)",
      attendance: "R25 PG Cl. 6.1-6.2 (MCA/MBA) / Cl. 7.1-7.2 (M.Tech)",
      credits: "R25 M.Tech Cl. 5.1 (68) / R25 MBA Cl. 4.1 (108) / R25 MCA Cl. 4.1 (82)",
    },
  },
  R21_PG: {
    id: "R21_PG",
    label: "R21 PG (M.Tech / MBA / MCA)",
    programmeLevel: "PG",
    failGrade: "F",
    totalPassPct: 50,
    theorySeePassPct: 40,
    practicalSeePassPct: 50,
    cieMax: 40,
    seeMax: 60,
    cieScheme: "R25_R21_PG",
    minCieEligibilityPct: 50,
    regularCredits: 68,
    lateralCredits: null,
    honorsMinorExtraCredits: null,
    creditRangeNote:
      "R21 M.Tech: 68 credits (Cl. 5.1); R21 MBA: 102 credits (Cl. 4.1); R21 MCA: 87 credits (Cl. 4.1).",
    cgpaConversionKind: "minus_half_x10",
    perSubjectAttendanceMinPct: 75,
    aggregateAttendanceMinPct: 75,
    condonationFloorPct: 65,
    hasAttendanceSessionalMarks: false,
    gradeBands: PG_A_PLUS_BANDS,
    citations: {
      grading: "R21 PG Cl. 10.1 (MCA) / Cl. 11.1 (MBA/M.Tech)",
      cgpaConversion: "R21 PG Cl. 10.5 (MCA) / Cl. 11.5 (MBA/M.Tech)",
      cie: "R21 PG Cl. 7.4-7.5 (MCA) / Cl. 7.1 (MBA) / Cl. 6.1-6.3 (M.Tech)",
      pass: "R21 PG Cl. 9 (MCA) / Cl. 10 (MBA/M.Tech)",
      attendance:
        "R21 MBA Cl. 6.1 & R21 M.Tech Cl. 8.1 (75% per subject); R21 MCA Cl. 5.1 (75% aggregate)",
      credits: "R21 M.Tech Cl. 5.1 (68) / R21 MBA Cl. 4.1 (102) / R21 MCA Cl. 4.1 (87)",
    },
  },
  R20_MCA: {
    id: "R20_MCA",
    label: "R20 MCA (PG)",
    programmeLevel: "PG",
    failGrade: "F",
    totalPassPct: 50,
    theorySeePassPct: 40,
    practicalSeePassPct: 50,
    cieMax: 40,
    seeMax: 60,
    cieScheme: "R20_MCA_R17_PG",
    minCieEligibilityPct: 50,
    regularCredits: 84,
    lateralCredits: null,
    honorsMinorExtraCredits: null,
    creditRangeNote: "Verify total MCA semester credits against the R20 MCA scheme of instruction.",
    cgpaConversionKind: "times_9_25",
    perSubjectAttendanceMinPct: null,
    aggregateAttendanceMinPct: 75,
    condonationFloorPct: 65,
    hasAttendanceSessionalMarks: false,
    gradeBands: PG_O_BANDS,
    citations: {
      grading: "R20 MCA Cl. 10.1",
      cgpaConversion: "R20 MCA Cl. 10.5 (9.25 x CGPA)",
      cie: "R20 MCA Cl. 7.3, 7.4, 7.6",
      pass: "R20 MCA Cl. 9",
      attendance: "R20 MCA Cl. 5.1, 5.2, 5.3",
      credits: "R20 MCA Scheme of Instruction",
    },
  },
  R17_PG: {
    id: "R17_PG",
    label: "R17 PG (M.Tech / MBA / MCA)",
    programmeLevel: "PG",
    failGrade: "F",
    totalPassPct: 50,
    theorySeePassPct: 40,
    practicalSeePassPct: 50,
    cieMax: 40,
    seeMax: 60,
    cieScheme: "R20_MCA_R17_PG",
    minCieEligibilityPct: 50,
    regularCredits: 120,
    lateralCredits: null,
    honorsMinorExtraCredits: null,
    creditRangeNote:
      "R17 MBA: 120 credits (Cl. 4.1). Check M.Tech/MCA scheme for programme-specific credit totals.",
    cgpaConversionKind: "times_9_25",
    perSubjectAttendanceMinPct: 75,
    aggregateAttendanceMinPct: 75,
    condonationFloorPct: 65,
    hasAttendanceSessionalMarks: false,
    gradeBands: PG_O_BANDS,
    citations: {
      grading: "R17 PG Cl. 10.1 (MCA/MBA) / Cl. 11.1 (M.Tech)",
      cgpaConversion: "R17 PG Cl. 10.5 (MCA/MBA) / Cl. 11.5 (M.Tech) (9.25 x CGPA)",
      cie: "R17 PG Cl. 6.1-6.3 (M.Tech) / Cl. 7.1 (MBA) / Cl. 7.4 (MCA)",
      pass: "R17 PG Cl. 9 (MCA/MBA) / Cl. 10 (M.Tech)",
      attendance: "R17 M.Tech Cl. 8.1 (75% per subject); R17 MBA/MCA Cl. 6.1/5.1 (75% aggregate)",
      credits: "R17 MBA Cl. 4.1 (120 Credits)",
    },
  },
};

export const CALC_REGULATION_IDS: CalcRegulationId[] = [
  "R26_BTECH",
  "R24_BTECH",
  "R24_BBA",
  "R20_BTECH",
  "R18_BTECH",
  "R16_BTECH",
  "R12_BTECH",
  "R25_PG",
  "R21_PG",
  "R20_MCA",
  "R17_PG",
];

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

function clamp(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, n));
}

export function resolveGradeFromMarks(
  regulation: CalcRegulationId,
  marks: number,
  options?: { seeMarks?: number; seeMax?: number; courseType?: "theory" | "practical" },
): { grade: string; points: number; passed: boolean; failReason?: string | undefined } {
  const spec = REGULATION_SPECS[regulation];
  const m = clamp(marks, 0, 100);

  if (options?.seeMarks !== undefined && options.seeMax && options.seeMax > 0) {
    const seePct = (options.seeMarks / options.seeMax) * 100;
    const minSeePct =
      options.courseType === "practical" ? spec.practicalSeePassPct : spec.theorySeePassPct;
    if (seePct < minSeePct) {
      return {
        grade: spec.failGrade,
        points: 0,
        passed: false,
        failReason: `SEE ${round2(seePct)}% is below the ${minSeePct}% minimum SEE pass requirement.`,
      };
    }
  }

  if (m < spec.totalPassPct) {
    return {
      grade: spec.failGrade,
      points: 0,
      passed: false,
      failReason: `Total ${round2(m)}% is below the ${spec.totalPassPct}% minimum aggregate pass requirement.`,
    };
  }

  for (const band of spec.gradeBands) {
    if (m >= band.minMarks) {
      return { grade: band.grade, points: band.points, passed: band.points > 0 };
    }
  }
  return { grade: spec.failGrade, points: 0, passed: false };
}

export function resolveGradeFromLetter(
  regulation: CalcRegulationId,
  letter: string,
): { grade: string; points: number } | null {
  const spec = REGULATION_SPECS[regulation];
  const clean = letter.trim().toUpperCase();
  const exact = spec.gradeBands.find((b) => b.grade.toUpperCase() === clean);
  if (exact) return { grade: exact.grade, points: exact.points };
  if (clean === "F" || clean === "U" || clean === "W" || clean === "AB") {
    return { grade: spec.failGrade, points: 0 };
  }
  return null;
}

export type SgpaCourseInput = {
  name?: string | undefined;
  credits: number;
  grade?: string | undefined;
  gradePoint?: number | undefined;
  marks?: number | undefined;
};

export type SgpaResolvedCourse = {
  name: string;
  credits: number;
  grade: string;
  gradePoint: number;
  creditPoints: number;
  included: boolean;
};

export type SgpaValue = {
  sgpa: number;
  totalCredits: number;
  totalCreditPoints: number;
  passedCredits: number;
  courses: SgpaResolvedCourse[];
};

export function calculateSgpa(
  regulation: CalcRegulationId,
  courses: SgpaCourseInput[],
): CalcResult<SgpaValue> {
  const spec = REGULATION_SPECS[regulation];
  const warnings: string[] = [];
  const steps: CalcStep[] = [];
  const resolved: SgpaResolvedCourse[] = [];

  let totalCredits = 0;
  let totalCreditPoints = 0;
  let passedCredits = 0;

  courses.forEach((c, idx) => {
    const name = c.name?.trim() || `Course ${idx + 1}`;
    const credits = Number.isFinite(c.credits) && c.credits >= 0 ? c.credits : 0;

    if (credits === 0) {
      resolved.push({
        name,
        credits: 0,
        grade: c.grade?.trim() || "MC/Audit",
        gradePoint: 0,
        creditPoints: 0,
        included: false,
      });
      warnings.push(`${name}: 0-credit/audit courses are excluded from SGPA computation.`);
      return;
    }

    let grade = spec.failGrade;
    let gp = 0;

    if (c.marks !== undefined && Number.isFinite(c.marks)) {
      const mRes = resolveGradeFromMarks(regulation, c.marks);
      grade = mRes.grade;
      gp = mRes.points;
    } else if (c.grade !== undefined && c.grade.trim() !== "") {
      const lRes = resolveGradeFromLetter(regulation, c.grade);
      if (lRes) {
        grade = lRes.grade;
        gp = lRes.points;
      } else {
        warnings.push(
          `${name}: Grade "${c.grade}" is not in the ${spec.label} grading scale; counted as 0 points (${spec.failGrade}).`,
        );
      }
    } else if (c.gradePoint !== undefined && Number.isFinite(c.gradePoint)) {
      gp = clamp(c.gradePoint, 0, 10);
      const matching = spec.gradeBands.find((b) => b.points === Math.round(gp));
      grade = matching ? matching.grade : gp === 0 ? spec.failGrade : `GP ${gp}`;
    } else {
      warnings.push(`${name}: No marks, grade, or grade point provided; treated as 0.`);
    }

    const cp = round2(credits * gp);
    totalCredits += credits;
    totalCreditPoints += cp;
    if (gp > 0) passedCredits += credits;

    resolved.push({
      name,
      credits,
      grade,
      gradePoint: gp,
      creditPoints: cp,
      included: true,
    });
    steps.push({
      label: name,
      formula: `${credits} credits × ${gp} GP (${grade})`,
      result: `${cp.toFixed(2)} credit points`,
    });
  });

  const sgpa = totalCredits > 0 ? round2(totalCreditPoints / totalCredits) : 0;
  if (totalCredits === 0) {
    warnings.push("Total credit weight is 0 — add at least one credit-bearing course.");
  }
  steps.push({
    label: "SGPA",
    formula: `Σ(Ci × Gi) / Σ(Ci) = ${round2(totalCreditPoints).toFixed(2)} / ${round2(totalCredits).toFixed(2)}`,
    result: sgpa.toFixed(2),
  });

  return {
    regulation,
    value: {
      sgpa,
      totalCredits: round2(totalCredits),
      totalCreditPoints: round2(totalCreditPoints),
      passedCredits: round2(passedCredits),
      courses: resolved,
    },
    steps,
    clauseCitations: [spec.citations.grading, spec.citations.pass],
    warnings,
    disclaimer: CALC_DISCLAIMER,
  };
}

export type SemesterSgpaInput = {
  semester: string;
  credits: number;
  sgpa: number;
};

export type CgpaValue = {
  cgpa: number;
  totalCredits: number;
  totalWeightedPoints: number;
  semesterCount: number;
};

export function calculateCgpa(
  regulation: CalcRegulationId,
  semesters: SemesterSgpaInput[],
): CalcResult<CgpaValue> {
  const spec = REGULATION_SPECS[regulation];
  const warnings: string[] = [];
  const steps: CalcStep[] = [];

  let totalCredits = 0;
  let totalWeighted = 0;
  let counted = 0;

  semesters.forEach((s, idx) => {
    const semLabel = s.semester.trim() || `Semester ${idx + 1}`;
    const credits = Number.isFinite(s.credits) && s.credits > 0 ? s.credits : 0;
    const sgpa = Number.isFinite(s.sgpa) ? clamp(s.sgpa, 0, 10) : 0;
    if (s.sgpa > 10 || s.sgpa < 0) {
      warnings.push(`${semLabel}: SGPA clamped to valid 0.00–10.00 range.`);
    }
    if (credits <= 0) return;
    const wp = round2(credits * sgpa);
    totalCredits += credits;
    totalWeighted += wp;
    counted += 1;
    steps.push({
      label: semLabel,
      formula: `${credits} credits × ${sgpa.toFixed(2)} SGPA`,
      result: `${wp.toFixed(2)} weighted points`,
    });
  });

  const cgpa = totalCredits > 0 ? round2(totalWeighted / totalCredits) : 0;
  if (totalCredits === 0) {
    warnings.push("Enter at least one semester with credits > 0.");
  }
  steps.push({
    label: "Cumulative CGPA",
    formula: `Σ(Si × Ci) / Σ(Ci) = ${round2(totalWeighted).toFixed(2)} / ${round2(totalCredits).toFixed(2)}`,
    result: cgpa.toFixed(2),
  });

  return {
    regulation,
    value: {
      cgpa,
      totalCredits: round2(totalCredits),
      totalWeightedPoints: round2(totalWeighted),
      semesterCount: counted,
    },
    steps,
    clauseCitations: [spec.citations.grading],
    warnings,
    disclaimer: CALC_DISCLAIMER,
  };
}

export type CgpaConversionValue = {
  supported: boolean;
  cgpa: number;
  percentage: number | null;
  formulaText: string;
  unverifiedUpstreamTypo?: boolean | undefined;
};

export function convertCgpaToPercentage(
  regulation: CalcRegulationId,
  rawCgpa: number,
): CalcResult<CgpaConversionValue> {
  const spec = REGULATION_SPECS[regulation];
  const warnings: string[] = [];
  const steps: CalcStep[] = [];
  const cgpa = Number.isFinite(rawCgpa) ? clamp(rawCgpa, 0, 10) : 0;
  if (!Number.isFinite(rawCgpa) || rawCgpa < 0 || rawCgpa > 10) {
    warnings.push("CGPA must be between 0.00 and 10.00.");
  }

  if (spec.cgpaConversionKind === "unsupported_r12") {
    warnings.push(
      "R12 B.Tech Regulations booklet does not publish an official CGPA-to-percentage conversion formula. Contact the RVRJC Examination Cell for an official equivalency certificate.",
    );
    return {
      regulation,
      value: {
        supported: false,
        cgpa: round2(cgpa),
        percentage: null,
        formulaText: "No official formula published in R12 B.Tech Regulations",
      },
      steps: [
        {
          label: "R12 Conversion Check",
          formula: "Lookup official R12 B.Tech conversion clause",
          result: "Not published in R12 booklet",
        },
      ],
      clauseCitations: [spec.citations.cgpaConversion],
      warnings,
      disclaimer: CALC_DISCLAIMER,
    };
  }

  if (spec.cgpaConversionKind === "times_9_25") {
    const pct = round2(clamp(9.25 * cgpa, 0, 100));
    steps.push({
      label: "CGPA to Percentage",
      formula: `9.25 × ${cgpa.toFixed(2)}`,
      result: `${pct.toFixed(2)}%`,
    });
    return {
      regulation,
      value: {
        supported: true,
        cgpa: round2(cgpa),
        percentage: pct,
        formulaText: "Percentage = 9.25 × CGPA",
      },
      steps,
      clauseCitations: [spec.citations.cgpaConversion],
      warnings,
      disclaimer: CALC_DISCLAIMER,
    };
  }

  if (spec.cgpaConversionKind === "r25_typo_warning") {
    const pct = round2(clamp((cgpa - 0.5) * 10, 0, 100));
    warnings.push(
      "Upstream R25 PG PDF Clauses 10.5/11.5 contain a typographical error printing '(CGPA-0.50)x100' instead of the standard '(CGPA-0.50)x10'. Showing standard '(CGPA - 0.50) × 10' below — confirm with the Examination Cell before official submissions.",
    );
    steps.push({
      label: "Standard Formula (subject to Exam Cell confirmation)",
      formula: `(${cgpa.toFixed(2)} - 0.50) × 10`,
      result: `${pct.toFixed(2)}%`,
    });
    return {
      regulation,
      value: {
        supported: true,
        cgpa: round2(cgpa),
        percentage: pct,
        formulaText: "Percentage = (CGPA - 0.50) × 10 (see R25 PDF typo warning)",
        unverifiedUpstreamTypo: true,
      },
      steps,
      clauseCitations: [spec.citations.cgpaConversion],
      warnings,
      disclaimer: CALC_DISCLAIMER,
    };
  }

  const pct = round2(clamp((cgpa - 0.5) * 10, 0, 100));
  if (cgpa < 0.5) {
    warnings.push("CGPA below 0.50 clamps equivalent percentage to 0.00%.");
  }
  steps.push({
    label: "CGPA to Percentage",
    formula: `(${cgpa.toFixed(2)} - 0.50) × 10`,
    result: `${pct.toFixed(2)}%`,
  });
  return {
    regulation,
    value: {
      supported: true,
      cgpa: round2(cgpa),
      percentage: pct,
      formulaText: "Percentage = (CGPA - 0.50) × 10",
    },
    steps,
    clauseCitations: [spec.citations.cgpaConversion],
    warnings,
    disclaimer: CALC_DISCLAIMER,
  };
}

export type CreditProgressOptions = {
  lateralEntry?: boolean | undefined;
  honorsOrMinor?: boolean | undefined;
  programmeVariant?: "MTECH" | "MBA" | "MCA" | undefined;
};

export type CreditProgressValue = {
  completedCredits: number;
  baseRequiredCredits: number;
  extraHonorsMinorCredits: number;
  targetCredits: number;
  remainingCredits: number;
  progressPct: number;
  eligibleForPromotionYear3Threshold?: number | undefined;
};

export function calculateCreditProgress(
  regulation: CalcRegulationId,
  completedCreditsRaw: number,
  options?: CreditProgressOptions,
): CalcResult<CreditProgressValue> {
  const spec = REGULATION_SPECS[regulation];
  const warnings: string[] = [];
  const steps: CalcStep[] = [];
  const completed = Math.max(0, Number.isFinite(completedCreditsRaw) ? completedCreditsRaw : 0);

  let baseTarget = spec.regularCredits;
  if (options?.lateralEntry && spec.lateralCredits !== null) {
    baseTarget = spec.lateralCredits;
  } else if (options?.lateralEntry && spec.lateralCredits === null) {
    warnings.push(
      `${spec.label} does not specify a lateral-entry credit target; using regular target.`,
    );
  }

  if (regulation === "R25_PG") {
    if (options?.programmeVariant === "MBA") baseTarget = 108;
    else if (options?.programmeVariant === "MCA") baseTarget = 82;
    else baseTarget = 68;
  } else if (regulation === "R21_PG") {
    if (options?.programmeVariant === "MBA") baseTarget = 102;
    else if (options?.programmeVariant === "MCA") baseTarget = 87;
    else baseTarget = 68;
  } else if (regulation === "R17_PG" && options?.programmeVariant === "MBA") {
    baseTarget = 120;
  }

  let extra = 0;
  if (options?.honorsOrMinor) {
    if (spec.honorsMinorExtraCredits !== null) {
      extra = spec.honorsMinorExtraCredits;
    } else {
      warnings.push(`${spec.label} does not include an Honors/Minor +20 credit track.`);
    }
  }

  if (regulation === "R16_BTECH") {
    warnings.push(
      "R16 B.Tech booklet contains an internal discrepancy: Clause 5.1 states 189 credits while Clause 12.1 states 160 credits. Confirm your branch scheme target with the Examination Cell.",
    );
  } else if (spec.creditRangeNote) {
    warnings.push(spec.creditRangeNote);
  }

  const target = baseTarget + extra;
  const remaining = round2(Math.max(0, target - completed));
  const progressPct = target > 0 ? round2(clamp((completed / target) * 100, 0, 100)) : 0;

  steps.push({
    label: "Base Degree Target",
    formula: options?.lateralEntry ? "Lateral Entry requirement" : "Regular Degree requirement",
    result: `${baseTarget} credits`,
  });
  if (extra > 0) {
    steps.push({
      label: "Honors / Minor Track",
      formula: "Additional Honors/Minor coursework",
      result: `+${extra} credits`,
    });
  }
  steps.push({
    label: "Progress",
    formula: `${completed} / ${target} credits`,
    result: `${progressPct.toFixed(2)}% (${remaining} remaining)`,
  });

  return {
    regulation,
    value: {
      completedCredits: round2(completed),
      baseRequiredCredits: baseTarget,
      extraHonorsMinorCredits: extra,
      targetCredits: target,
      remainingCredits: remaining,
      progressPct,
    },
    steps,
    clauseCitations: [spec.citations.credits],
    warnings,
    disclaimer: CALC_DISCLAIMER,
  };
}

export type CieInput = {
  mid1: number;
  mid2: number;
  midMax?: number | undefined; // e.g., 18, 20, or 30 depending on regulation
  assignmentOrQuiz?: number | undefined;
  assignment2?: number | undefined; // used in R18/R16 (two assignment tests out of 12)
  quiz?: number | undefined; // used in R18/R16 (/5)
  attendancePct?: number | undefined; // converts to /5 when applicable
  attendanceMarksOverride?: number | undefined;
};

export type CieValue = {
  cieMarks: number;
  cieMax: number;
  seeMax: number;
  ciePct: number;
  eligibleForSee: boolean;
  midComponent: number;
  otherComponent: number;
  attendanceComponent: number;
};

export function attendancePctToMarks(pct: number, regulation?: CalcRegulationId): number {
  if (!Number.isFinite(pct) || pct < 75) return 0;
  // Verified verbatim: R16 B.Tech Cl. 8.2 & R12 B.Tech Cl. 7.2 award 1 / 2 / 4 / 5 marks
  if (regulation === "R16_BTECH" || regulation === "R12_BTECH") {
    if (pct < 80) return 1;
    if (pct < 85) return 2;
    if (pct < 90) return 4;
    return 5;
  }
  // R26/R24 B.Tech & BBA Cl. 7.2, R20/R18 B.Tech Cl. 8.2 award 2 / 3 / 4 / 5 marks
  if (pct < 80) return 2;
  if (pct < 85) return 3;
  if (pct < 90) return 4;
  return 5;
}

export function calculateCie(regulation: CalcRegulationId, input: CieInput): CalcResult<CieValue> {
  const spec = REGULATION_SPECS[regulation];
  const warnings: string[] = [];
  const steps: CalcStep[] = [];

  const m1 = Math.max(0, Number.isFinite(input.mid1) ? input.mid1 : 0);
  const m2 = Math.max(0, Number.isFinite(input.mid2) ? input.mid2 : 0);
  const higher = Math.max(m1, m2);
  const lower = Math.min(m1, m2);

  let midComponent = 0;
  let otherComponent = 0;
  let attendanceComponent = 0;

  const computeAttendanceMarks = () => {
    if (!spec.hasAttendanceSessionalMarks) return 0;
    if (
      input.attendanceMarksOverride !== undefined &&
      Number.isFinite(input.attendanceMarksOverride)
    ) {
      return clamp(input.attendanceMarksOverride, 0, 5);
    }
    if (input.attendancePct !== undefined && Number.isFinite(input.attendancePct)) {
      return attendancePctToMarks(input.attendancePct, regulation);
    }
    return 0;
  };

  switch (spec.cieScheme) {
    case "R26_BTECH": {
      const midCap = input.midMax && input.midMax > 0 ? input.midMax : 20;
      const s1 = clamp((m1 / midCap) * 20, 0, 20);
      const s2 = clamp((m2 / midCap) * 20, 0, 20);
      midComponent = round2((s1 + s2) / 2);
      otherComponent = clamp(input.assignmentOrQuiz ?? 0, 0, 15);
      attendanceComponent = computeAttendanceMarks();
      steps.push(
        {
          label: "Mid-Semester Average",
          formula: `(${round2(s1)} + ${round2(s2)}) / 2 (out of 20)`,
          result: `${midComponent.toFixed(2)} / 20`,
        },
        {
          label: "Term Work / Skill / Lab-Activity",
          formula: "Scaled coursework / assignments (max 15)",
          result: `${otherComponent.toFixed(2)} / 15`,
        },
        {
          label: "Attendance Sessional Marks",
          formula: "Cl. 7.2 slab (>=90%:5, 85-90:4, 80-85:3, 75-80:2)",
          result: `${attendanceComponent.toFixed(2)} / 5`,
        },
      );
      break;
    }

    case "R24_BTECH":
    case "R20_BTECH": {
      const midCap = input.midMax && input.midMax > 0 ? input.midMax : 18;
      const h18 = clamp((higher / midCap) * 18, 0, 18);
      const l18 = clamp((lower / midCap) * 18, 0, 18);
      midComponent = round2((15 / 18) * h18 + (3 / 18) * l18);
      otherComponent = clamp(input.assignmentOrQuiz ?? 0, 0, 7);
      attendanceComponent = computeAttendanceMarks();
      steps.push(
        {
          label: "Weighted Mid-Exam Component",
          formula: `(15/18)×${round2(h18)} + (3/18)×${round2(l18)}`,
          result: `${midComponent.toFixed(2)} / 18`,
        },
        {
          label: "Quizzes / Assignments",
          formula: "Continuous quizzes/assignments (max 7)",
          result: `${otherComponent.toFixed(2)} / 7`,
        },
        {
          label: "Attendance Sessional Marks",
          formula: "Cl. 7.2 / 8.2 slab (max 5)",
          result: `${attendanceComponent.toFixed(2)} / 5`,
        },
      );
      break;
    }

    case "R24_BBA": {
      const midCap = input.midMax && input.midMax > 0 ? input.midMax : 20;
      const h20 = clamp((higher / midCap) * 20, 0, 20);
      const l20 = clamp((lower / midCap) * 20, 0, 20);
      midComponent = round2((16 / 20) * h20 + (4 / 20) * l20);
      otherComponent = clamp(input.assignmentOrQuiz ?? 0, 0, 5);
      attendanceComponent = computeAttendanceMarks();
      steps.push(
        {
          label: "Weighted Mid-Exam Component",
          formula: `(16/20)×${round2(h20)} + (4/20)×${round2(l20)}`,
          result: `${midComponent.toFixed(2)} / 20`,
        },
        {
          label: "Seminar / Assignment",
          formula: "Seminar / coursework (max 5)",
          result: `${otherComponent.toFixed(2)} / 5`,
        },
        {
          label: "Attendance Sessional Marks",
          formula: "Cl. 7.2 slab (max 5)",
          result: `${attendanceComponent.toFixed(2)} / 5`,
        },
      );
      break;
    }

    case "R18_R16_BTECH":
    case "R12_BTECH": {
      // Verified verbatim: R18 Cl. 6.2, R16 Cl. 6.2, and R12 Cl. 5.2 all use
      // 15/18 + 3/18 mids, 10/12 + 2/12 assignments, 5 quiz, and 5 attendance (total 40).
      const midCap = input.midMax && input.midMax > 0 ? input.midMax : 18;
      const h18 = clamp((higher / midCap) * 18, 0, 18);
      const l18 = clamp((lower / midCap) * 18, 0, 18);
      const midPart = (15 / 18) * h18 + (3 / 18) * l18;

      const a1 = clamp(input.assignmentOrQuiz ?? 0, 0, 12);
      const a2 = clamp(input.assignment2 ?? a1, 0, 12);
      const aHigh = Math.max(a1, a2);
      const aLow = Math.min(a1, a2);
      const assignPart = (10 / 12) * aHigh + (2 / 12) * aLow;

      const quizPart = clamp(input.quiz ?? 0, 0, 5);
      midComponent = round2(midPart);
      otherComponent = round2(assignPart + quizPart);
      attendanceComponent = computeAttendanceMarks();
      const attSlabNote =
        regulation === "R16_BTECH"
          ? "Cl. 8.2 slab (>=90%:5, 85-90:4, 80-85:2, 75-80:1)"
          : regulation === "R12_BTECH"
            ? "Cl. 7.2 slab (>=90%:5, 85-90:4, 80-85:2, 75-80:1)"
            : "Cl. 8.2 slab (>=90%:5, 85-90:4, 80-85:3, 75-80:2)";
      steps.push(
        {
          label: "Weighted Mid-Exam Component",
          formula: `(15/18)×${round2(h18)} + (3/18)×${round2(l18)}`,
          result: `${midComponent.toFixed(2)} / 18`,
        },
        {
          label: "Weighted Assignments + Quiz",
          formula: `(10/12)×${aHigh} + (2/12)×${aLow} + ${quizPart} quiz`,
          result: `${otherComponent.toFixed(2)} / 17`,
        },
        {
          label: "Attendance Sessional Marks",
          formula: attSlabNote,
          result: `${attendanceComponent.toFixed(2)} / 5`,
        },
      );
      break;
    }

    case "R25_R21_PG":
    case "R20_MCA_R17_PG": {
      const midCap = input.midMax && input.midMax > 0 ? input.midMax : 30;
      const h30 = clamp((higher / midCap) * 30, 0, 30);
      const l30 = clamp((lower / midCap) * 30, 0, 30);
      midComponent = round2((24 / 30) * h30 + (6 / 30) * l30);
      otherComponent = clamp(input.assignmentOrQuiz ?? 0, 0, 10);
      attendanceComponent = 0;
      steps.push(
        {
          label: "Weighted Internal Test (80/20 split)",
          formula: `(24/30)×${round2(h30)} + (6/30)×${round2(l30)}`,
          result: `${midComponent.toFixed(2)} / 30`,
        },
        {
          label: "Assignment / Seminar",
          formula: "Assignments / classroom performance (max 10)",
          result: `${otherComponent.toFixed(2)} / 10`,
        },
      );
      break;
    }
  }

  const totalCie = round2(
    clamp(midComponent + otherComponent + attendanceComponent, 0, spec.cieMax),
  );
  const ciePct = round2((totalCie / spec.cieMax) * 100);
  const minRequired = (spec.minCieEligibilityPct / 100) * spec.cieMax;
  const eligibleForSee = totalCie >= minRequired;

  if (!eligibleForSee) {
    warnings.push(
      `Estimated CIE ${totalCie.toFixed(2)}/${spec.cieMax} (${ciePct.toFixed(1)}%) is below the ${spec.minCieEligibilityPct}% minimum (${minRequired}/${spec.cieMax}) typically required for SEE eligibility.`,
    );
  }

  steps.push({
    label: "Total CIE / Sessional",
    formula: `${midComponent.toFixed(2)} + ${otherComponent.toFixed(2)} + ${attendanceComponent.toFixed(2)}`,
    result: `${totalCie.toFixed(2)} / ${spec.cieMax} (${ciePct.toFixed(1)}%)`,
  });

  return {
    regulation,
    value: {
      cieMarks: totalCie,
      cieMax: spec.cieMax,
      seeMax: spec.seeMax,
      ciePct,
      eligibleForSee,
      midComponent,
      otherComponent,
      attendanceComponent,
    },
    steps,
    clauseCitations: [spec.citations.cie, spec.citations.pass],
    warnings,
    disclaimer: CALC_DISCLAIMER,
  };
}

export type SeeTargetRow = {
  grade: string;
  points: number;
  requiredTotalMarks: number;
  minSeeNeeded: number;
  seeMax: number;
  achievable: boolean;
  note: string;
};

export type SeeTargetsValue = {
  cieMarks: number;
  cieMax: number;
  seeMax: number;
  courseType: "theory" | "practical";
  minSeePassMarks: number;
  targets: SeeTargetRow[];
};

export function calculateSeeTargets(
  regulation: CalcRegulationId,
  cieMarksRaw: number,
  courseType: "theory" | "practical" = "theory",
): CalcResult<SeeTargetsValue> {
  const spec = REGULATION_SPECS[regulation];
  const warnings: string[] = [];
  const cieMarks = round2(clamp(Number.isFinite(cieMarksRaw) ? cieMarksRaw : 0, 0, spec.cieMax));
  const seePassPct = courseType === "practical" ? spec.practicalSeePassPct : spec.theorySeePassPct;
  const minSeePassMarks = Math.ceil((seePassPct / 100) * spec.seeMax);

  const targets: SeeTargetRow[] = spec.gradeBands
    .filter((b) => b.points > 0)
    .map((band) => {
      const requiredTotal = Math.max(band.minMarks, spec.totalPassPct);
      const fromTotal = Math.ceil(requiredTotal - cieMarks);
      const needed = Math.max(minSeePassMarks, Math.max(0, fromTotal));
      const achievable = needed <= spec.seeMax;
      return {
        grade: band.grade,
        points: band.points,
        requiredTotalMarks: requiredTotal,
        minSeeNeeded: needed,
        seeMax: spec.seeMax,
        achievable,
        note: achievable
          ? needed === minSeePassMarks && fromTotal < minSeePassMarks
            ? `Floored by ${seePassPct}% SEE pass rule (${minSeePassMarks}/${spec.seeMax})`
            : `Total >= ${requiredTotal}/100`
          : `Requires ${needed}/${spec.seeMax} (exceeds max SEE ${spec.seeMax})`,
      };
    });

  if (cieMarks < (spec.minCieEligibilityPct / 100) * spec.cieMax) {
    warnings.push(
      `CIE ${cieMarks}/${spec.cieMax} is below 50% — verify SEE eligibility under ${spec.label} regulations.`,
    );
  }

  return {
    regulation,
    value: {
      cieMarks,
      cieMax: spec.cieMax,
      seeMax: spec.seeMax,
      courseType,
      minSeePassMarks,
      targets,
    },
    steps: [
      {
        label: "Minimum SEE Pass Marks",
        formula: `${seePassPct}% of ${spec.seeMax} (${courseType})`,
        result: `${minSeePassMarks} / ${spec.seeMax}`,
      },
      {
        label: "Minimum Aggregate Pass",
        formula: `CIE + SEE >= ${spec.totalPassPct}/100`,
        result: `${Math.max(minSeePassMarks, Math.ceil(spec.totalPassPct - cieMarks))} / ${spec.seeMax} SEE needed`,
      },
    ],
    clauseCitations: [spec.citations.pass, spec.citations.grading],
    warnings,
    disclaimer: CALC_DISCLAIMER,
  };
}

export type AttendanceStatus =
  "eligible" | "condonation_zone" | "detention_risk" | "no_classes_conducted";

export type AttendanceOptions = {
  subjectAttended?: number | undefined;
  subjectConducted?: number | undefined;
  pgProgramme?: "MBA" | "MTECH" | "MCA" | undefined;
};

export type AttendanceValue = {
  attended: number;
  conducted: number;
  percentage: number;
  status: AttendanceStatus;
  classesNeededFor75: number;
  classesNeededFor65: number;
  safeBunkableAt75: number;
  sessionalAttendanceMarks: number | null;
  subjectPercentage?: number | undefined;
  subjectCompliant?: boolean | undefined;
};

export function calculateAttendance(
  regulation: CalcRegulationId,
  attendedRaw: number,
  conductedRaw: number,
  options?: AttendanceOptions,
): CalcResult<AttendanceValue> {
  const spec = REGULATION_SPECS[regulation];
  const warnings: string[] = [];
  const steps: CalcStep[] = [];

  const conducted = Math.max(0, Math.floor(Number.isFinite(conductedRaw) ? conductedRaw : 0));
  const attended = clamp(Math.floor(Number.isFinite(attendedRaw) ? attendedRaw : 0), 0, conducted);
  if (attendedRaw > conductedRaw && conducted > 0) {
    warnings.push("Attended classes cannot exceed conducted classes; clamped to conducted count.");
  }

  if (conducted === 0) {
    warnings.push("No conducted classes recorded (conducted = 0). Enter conducted classes > 0.");
    return {
      regulation,
      value: {
        attended: 0,
        conducted: 0,
        percentage: 0,
        status: "no_classes_conducted",
        classesNeededFor75: 0,
        classesNeededFor65: 0,
        safeBunkableAt75: 0,
        sessionalAttendanceMarks: spec.hasAttendanceSessionalMarks ? 0 : null,
      },
      steps: [
        {
          label: "Attendance Percentage",
          formula: "0 / 0 classes",
          result: "N/A (no classes conducted)",
        },
      ],
      clauseCitations: [spec.citations.attendance],
      warnings,
      disclaimer: CALC_DISCLAIMER,
    };
  }

  const pct = round2((attended / conducted) * 100);
  let status: AttendanceStatus = "eligible";
  if (pct < spec.condonationFloorPct) {
    status = "detention_risk";
  } else if (pct < spec.aggregateAttendanceMinPct) {
    status = "condonation_zone";
    warnings.push(
      `Between ${spec.condonationFloorPct}% and 74.99%: Medical Condonation Zone (up to 10% shortage may be condoned only on genuine medical grounds subject to Principal approval).`,
    );
  }

  // Consecutive classes x to attend: (attended + x) / (conducted + x) >= target
  const neededFor = (target: number) =>
    pct >= target * 100
      ? 0
      : Math.max(0, Math.ceil((target * conducted - attended) / (1 - target)));
  const classesNeededFor75 = neededFor(0.75);
  const classesNeededFor65 = neededFor(0.65);

  // Max consecutive misses y while keeping attended / (conducted + y) >= 0.75
  const safeBunkableAt75 = pct >= 75 ? Math.max(0, Math.floor(attended / 0.75 - conducted)) : 0;

  const sessionalMarks = spec.hasAttendanceSessionalMarks
    ? attendancePctToMarks(pct, regulation)
    : null;

  steps.push({
    label: "Attendance Percentage",
    formula: `(${attended} / ${conducted}) × 100`,
    result: `${pct.toFixed(2)}%`,
  });
  if (pct >= 75) {
    steps.push({
      label: "Safe Buffer at >=75%",
      formula: `floor(${attended} / 0.75 - ${conducted})`,
      result: `${safeBunkableAt75} additional classes can be missed safely`,
    });
  } else {
    steps.push(
      {
        label: "Consecutive Classes Needed for 75%",
        formula: `ceil((0.75 × ${conducted} - ${attended}) / 0.25)`,
        result: `${classesNeededFor75} consecutive classes`,
      },
      {
        label: "Consecutive Classes Needed for 65% (Condonation Floor)",
        formula: `ceil((0.65 × ${conducted} - ${attended}) / 0.35)`,
        result: `${classesNeededFor65} consecutive classes`,
      },
    );
  }

  // Regulation-specific per-subject attendance nuances
  let subjectPct: number | undefined;
  let subjectCompliant: boolean | undefined;

  if (regulation === "R20_BTECH") {
    warnings.push(
      "R20 B.Tech Cl. 8.1 & 8.5 require BOTH >=75% aggregate attendance AND a minimum of 50% attendance in EACH individual subject.",
    );
  } else if (regulation === "R21_PG") {
    if (options?.pgProgramme === "MCA") {
      warnings.push(
        "R21 MCA Cl. 5.1 enforces 75% aggregate attendance across prescribed subjects.",
      );
    } else {
      warnings.push(
        "R21 MBA Cl. 6.1 and R21 M.Tech Cl. 8.1 require >=75% attendance in EACH individual subject (not merely aggregate).",
      );
    }
  } else if (regulation === "R17_PG") {
    warnings.push(
      "R17 M.Tech Cl. 8.1 requires 75% in each subject; R17 MBA/MCA require 75% aggregate.",
    );
  }

  if (
    options?.subjectConducted !== undefined &&
    options.subjectConducted > 0 &&
    options.subjectAttended !== undefined
  ) {
    const sc = Math.floor(options.subjectConducted);
    const sa = clamp(Math.floor(options.subjectAttended), 0, sc);
    subjectPct = round2((sa / sc) * 100);
    const requiredSubPct =
      regulation === "R20_BTECH"
        ? 50
        : (regulation === "R21_PG" && options.pgProgramme !== "MCA") ||
            (regulation === "R17_PG" && options.pgProgramme === "MTECH")
          ? 75
          : 0;
    subjectCompliant = requiredSubPct === 0 ? true : subjectPct >= requiredSubPct;
    if (!subjectCompliant) {
      warnings.push(
        `Per-subject attendance ${subjectPct.toFixed(2)}% is below the ${requiredSubPct}% per-subject minimum for ${spec.label}.`,
      );
    }
    steps.push({
      label: "Individual Subject Check",
      formula: `(${sa} / ${sc}) × 100`,
      result: `${subjectPct.toFixed(2)}%${requiredSubPct > 0 ? ` (min ${requiredSubPct}% required)` : ""}`,
    });
  }

  return {
    regulation,
    value: {
      attended,
      conducted,
      percentage: pct,
      status,
      classesNeededFor75,
      classesNeededFor65,
      safeBunkableAt75,
      sessionalAttendanceMarks: sessionalMarks,
      ...(subjectPct !== undefined ? { subjectPercentage: subjectPct } : {}),
      ...(subjectCompliant !== undefined ? { subjectCompliant } : {}),
    },
    steps,
    clauseCitations: [spec.citations.attendance],
    warnings,
    disclaimer: CALC_DISCLAIMER,
  };
}
