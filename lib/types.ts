export type PaperStatus =
  | "parsing"
  | "ready"
  | "queued"
  | "analyzing"
  | "done"
  | "error";

export type ReadingStatus = "inbox" | "reading" | "reviewed" | "archived";

export type PaperAnalysis = {
  title_original: string;
  title_cn: string;
  authors: string[];
  year: string;
  journal: string;
  doi: string;
  keywords: string[];
  research_field: string;
  one_sentence: string;
  background: string;
  research_question: string;
  theoretical_basis: string;
  method: string;
  sample_data: string;
  key_results: string;
  conclusions: string;
  innovations: string;
  limitations: string;
  research_ideas: string[];
  plain_summary: string;
  integrated_summary: string;
  oral_script: string;
  evidence_pages: string[];
  missing_information: string[];
  confidence: "高" | "中" | "低" | string;
};

export type PaperRecord = {
  id: string;
  fileName: string;
  fileSize: number;
  pageCount: number;
  extractedChars: number;
  extractedText: string;
  truncated: boolean;
  status: PaperStatus;
  progress: number;
  stage: string;
  error?: string;
  analysis?: PaperAnalysis;
  createdAt: number;
  updatedAt: number;
  tags: string[];
  favorite: boolean;
  readingStatus: ReadingStatus;
  notes: string;
  lastModel?: string;
  analysisHistory: AnalysisSnapshot[];
};

export type AnalysisSnapshot = {
  id: string;
  createdAt: number;
  model: string;
  analysis: PaperAnalysis;
};

export type ComparisonAnalysis = {
  overview: string;
  common_ground: string[];
  key_differences: string[];
  research_gaps: string[];
  candidate_topics: string[];
};

export type KeyInfo = {
  label?: string;
  is_free_tier?: boolean;
  limit_remaining?: number | null;
  usage_daily?: number;
};

export type ActivityRecord = {
  id: string;
  createdAt: number;
  type: "import" | "analysis" | "compare" | "edit" | "delete" | "backup" | "system";
  message: string;
  paperId?: string;
};

export type SavedComparison = {
  value: ComparisonAnalysis;
  paperIds: string[];
  createdAt: number;
  model: string;
};

export type WorkspaceBackup = {
  schemaVersion: 1;
  exportedAt: number;
  papers: PaperRecord[];
  activities: ActivityRecord[];
  comparison: SavedComparison | null;
};
