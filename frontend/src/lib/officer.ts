import type { CheckResult, OfficeType, Trace } from "@/lib/checks";

export type DistrictStat = {
  district: string;
  lat: number;
  lng: number;
  events: number | null; // null = fewer than k_min, hidden
  blockers: number | null;
  top_rule: string | null;
};

export type Summary = {
  window_days: number;
  k_min: number;
  includes_demo_data: boolean;
  blockers_7d: number;
  reviews_7d: number;
  open_conflicts: number;
  districts_reporting: number;
  weekly_events: number[];
  districts: DistrictStat[];
  top_rules: { rule_id: string; title: string; version: number | null; blockers: number | null; reviews: number | null; total: number }[];
};

export type RuleData = {
  id: string;
  service: string;
  title: string;
  condition: string;
  requirement_type: string;
  required_docs: string[];
  fields: string[];
  source_id: string;
  excerpt: string;
  status: "draft" | "verified";
  version: number;
  office_type: OfficeType;
  action: string;
};

export type ProposedChange = Partial<Pick<RuleData, "title" | "condition" | "required_docs" | "fields" | "excerpt" | "action" | "office_type">>;

export type ConflictStatus = "open" | "approved" | "rejected" | "sent_back" | "no_conflict";

export type ConflictSummary = {
  id: string;
  rule_id: string;
  rule_title: string;
  rule_version: number;
  current_version: number | null;
  status: ConflictStatus;
  headline: string;
  has_conflict: boolean;
  confidence: "high" | "medium" | "low" | null;
  created_at: string;
  reviewed_by: string | null;
  reviewed_at: string | null;
  applied_version: number | null;
};

export type Passage = {
  id: string;
  rule_id: string;
  source_id: string;
  effective_date: string;
  scope: string;
  text: string;
  source: { id: string; title: string; url: string; publisher: string; published_date: string } | null;
};

export type NoticeText = { title: string; body: string };
export type PublicNotice = { en: NoticeText; si: NoticeText; ta: NoticeText; model?: string; drafted_by?: string };
export type ConflictDetail = ConflictSummary & {
  analysis: {
    has_conflict: boolean;
    headline: string;
    differences: { aspect: string; source_a: string; source_b: string }[];
    quotes_a: string[];
    quotes_b: string[];
    date_note: string;
    scope_note: string;
    recommendation: string;
    proposed_change: ProposedChange | null;
    confidence: "high" | "medium" | "low";
  };
  trace: { model?: string; latency_ms?: number; input_tokens?: number; output_tokens?: number };
  review_note: string;
  notice: PublicNotice | null;
  rule: RuleData | null;
  passages: Passage[];
  cases: { id: string; label: string }[];
};

export type RuleRow = RuleData & { changed_by: string; changed_at: string; change_note: string };
export type RuleVersionRow = { version: number; data: RuleData; change_note: string; created_by: string; created_at: string };
export type AuditRow = { id: number; at: string; actor: string; action: string; target: string; detail: string };

export type ReplayCheck = CheckResult & { title: string; version: number | null };
export type Replay = {
  case_id: string;
  label: string;
  district: string;
  answers: Record<string, unknown>;
  before: ReplayCheck[];
  after: ReplayCheck[];
};

export type TraceRun = {
  id: string;
  kind: "preflight" | "policy";
  label: string;
  created_at: string;
  language: string;
  steps: Trace[];
  latency_ms: number;
  tokens: number;
  errors: number;
};

export const DOC_TYPES = [
  "birth_certificate",
  "nic",
  "passport_application",
  "old_passport",
  "nic_application",
  "driving_licence_application",
  "old_driving_licence",
  "medical_certificate",
  "certificate_request",
  "gn_certificate",
  "parent_consent",
  "marriage_certificate",
  "proof_of_relationship",
  "police_report",
];
export const OFFICE_TYPES: OfficeType[] = [
  "grama_niladhari",
  "divisional_secretariat",
  "registrar",
  "passport_office",
  "dmt_office",
  "medical_centre",
  "police_station",
  "online",
];

/** Format a timestamp from the API (stored as UTC, sometimes without a zone suffix). */
export function parseUtc(s: string): Date {
  return new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(s) ? s : `${s}Z`);
}
