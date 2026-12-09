import { API_URL, ApiError, type Lang } from "@/lib/api";
import { getFirebaseAuth } from "@/lib/firebase";

export type Outcome = "ready" | "blocker" | "review" | "unknown";
export type OfficeType =
  | "grama_niladhari"
  | "divisional_secretariat"
  | "registrar"
  | "passport_office"
  | "dmt_office"
  | "medical_centre"
  | "police_station"
  | "online";
export type Stage = "document_intelligence" | "policy_retrieval" | "checks_and_journey" | "report_writer";

/** Answers to a service's questions, keyed by question id (see lib/services.ts). */
export type Answers = Record<string, number | boolean | string>;

export type CheckResult = { rule_id: string; result: Outcome; reason: string; evidence: string[] };
export type JourneyStep = { order: number; action: string; office_type: OfficeType; rule_ids: string[] };
export type Report = {
  case_id: string;
  language: Lang;
  summary: string;
  readiness: number;
  checks: CheckResult[];
  journey: JourneyStep[];
  trips_needed: number;
  unknowns: string[];
  disclaimer: string;
};
export type Trace = {
  agent: string;
  model: string | null;
  latency_ms: number;
  input_tokens: number;
  output_tokens: number;
  status: "ok" | "error" | "skipped";
  detail: string | null;
};
export type RuleInfo = {
  id: string;
  title: string;
  excerpt: string;
  source_id: string;
  status: "draft" | "verified";
  version: number;
  action: string;
  office_type: OfficeType;
  related_service?: string | null;
};
export type Stop = {
  order: number;
  office_type: OfficeType;
  name: string;
  lat: number | null;
  lng: number | null;
  distance_km: number | null;
};

export type CheckSummary = {
  id: string;
  service: string;
  member_id?: string | null;
  member_name?: string | null;
  feedback?: "right" | "different" | null;
  district: string;
  language: Lang;
  readiness: number;
  blockers: number;
  reviews: number;
  trips_needed: number;
  created_at: string;
};
export type ChangedRule = { id: string; title: string; was: number; now: number };
export type Expiry = { doc_type: string; expiry_date: string; check_id?: string };
export type Text = Record<Lang, string>;
export type Estimate = {
  status: string;
  fees: { label: Text; amount: number }[];
  fee_total: number;
  fee_note: Text | null;
  processing: Text | null;
  trips?: number;
  online_steps?: number;
  hours?: number;
  travel_km?: number;
  travel_cost?: number;
  total_cost?: number;
  assumptions?: { travel_kmh: number; travel_rs_per_km: number };
};
export type Hours = { days: number[]; open: string; close: string };
export type Closure = { date: string; name: Text; approximate: boolean };
export type VisitPlan = {
  today: string;
  closures: Closure[];
  stops: { order: number; office_type: OfficeType; hours: Hours | null; next_open: string | null }[];
};
export type FormField = {
  field: string;
  label: Text;
  value: string | null;
  doc_type: string | null;
  alternatives: { value: string; doc_type: string; confidence: number }[];
};
export type FamilyMember = { id: string; name: string; relation: string };

export type CheckDetail = CheckSummary & {
  changed_rules: ChangedRule[];
  estimate: Estimate | null;
  visit: VisitPlan | null;
  expiries: Expiry[] | null;
  answers: Answers;
  report: Report;
  trace: Trace[];
  rules: RuleInfo[];
  stops: Stop[];
};
export type SampleCase = {
  id: string;
  label: string;
  labels: Partial<Record<Lang, string>>;
  district: string;
  answers: Answers;
  files: string[];
};

export type RunEvent =
  | { type: "start"; stages: Stage[] }
  | { type: "stage"; agent: Stage; traces: Trace[] }
  | { type: "result"; id: string; form?: FormField[] }
  | { type: "error"; message: string };

export type RunInput = {
  service: string;
  answers: Answers;
  district: string;
  language: Lang;
  files: File[];
  sampleCase?: string;
  memberId?: string;
};

/** Start a check and call onEvent for each Server-Sent Event until the stream ends. */
export async function runCheck(input: RunInput, onEvent: (e: RunEvent) => void, signal?: AbortSignal) {
  const body = new FormData();
  body.set("service", input.service);
  body.set("answers", JSON.stringify(input.answers));
  body.set("district", input.district);
  body.set("language", input.language);
  if (input.memberId) body.set("member_id", input.memberId);
  if (input.sampleCase) body.set("sample_case", input.sampleCase);
  else input.files.forEach((f) => body.append("files", f, f.name));

  const token = await getFirebaseAuth().currentUser?.getIdToken();
  let res: Response;
  try {
    res = await fetch(`${API_URL}/checks/run`, {
      method: "POST",
      body,
      signal,
      headers: { Accept: "text/event-stream", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    });
  } catch (e) {
    if ((e as Error).name === "AbortError") return;
    throw new ApiError(0, "Couldn't reach the LakCivics server. Check your connection and try again.");
  }
  if (!res.ok || !res.body) {
    const detail = await res.json().then((b) => b?.detail).catch(() => null);
    throw new ApiError(res.status, typeof detail === "string" ? detail : "Something went wrong. Try again.");
  }

  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += value;
    let split: number;
    while ((split = buffer.indexOf("\n\n")) !== -1) {
      const block = buffer.slice(0, split);
      buffer = buffer.slice(split + 2);
      let event = "message";
      let data = "";
      for (const line of block.split("\n")) {
        if (line.startsWith("event: ")) event = line.slice(7);
        else if (line.startsWith("data: ")) data += line.slice(6);
      }
      if (!data) continue;
      onEvent({ type: event, ...JSON.parse(data) } as RunEvent);
    }
  }
}

/** "Fill the form for me": details read from documents live in this tab only (sessionStorage), never on the server. */
const FORM_KEY = "lakcivics.form.";
export function saveForm(checkId: string, form: FormField[]) {
  try {
    sessionStorage.setItem(FORM_KEY + checkId, JSON.stringify(form));
  } catch {
    // storage full or blocked: the form simply won't be available
  }
}
export function loadForm(checkId: string): FormField[] | null {
  try {
    const raw = sessionStorage.getItem(FORM_KEY + checkId);
    return raw ? (JSON.parse(raw) as FormField[]) : null;
  } catch {
    return null;
  }
}

export const RS = new Intl.NumberFormat("en-LK", { maximumFractionDigits: 0 });
export function rupees(n: number) {
  return `Rs ${RS.format(n)}`;
}
