"use client";

import { useState } from "react";
import { CircleCheck, CircleHelp, Eye, OctagonAlert, Sparkles } from "lucide-react";
import Link from "next/link";
import { Button, buttonVariants } from "@/components/ui/button";

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";

// Temporary Phase 0 page: shows the theme and checks the backend + Gemini.
// Replaced by the landing page in Phase 5.
export default function Home() {
  const [result, setResult] = useState<string>("");
  const [loading, setLoading] = useState(false);

  async function ping() {
    setLoading(true);
    setResult("");
    try {
      const res = await fetch(`${API_URL}/ai/ping`);
      const data = await res.json();
      setResult(res.ok ? `${data.model} · ${data.latency_ms} ms\n${data.reply}` : `Error: ${data.detail}`);
    } catch {
      setResult("Couldn't reach the backend. Is it running on port 8000?");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-16">
      <div className="flex items-center justify-between">
        <p className="text-sm font-medium text-brand">LakCivics · developer check page</p>
        <Link href="/login" className={buttonVariants({ size: "lg" })}>
          Sign in
        </Link>
      </div>
      <h1 className="mt-2 text-4xl font-semibold">Zero confusion. Zero wasted journeys.</h1>
      <p className="mt-3 text-muted-foreground">
        ඔබේ අයදුම්පත ගමනට පෙර පරීක්ෂා කරන්න · உங்கள் விண்ணப்பத்தை பயணத்திற்கு முன் சரிபார்க்கவும்
      </p>

      <div className="mt-8 flex flex-wrap gap-2">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-success-container px-3 py-1 text-sm font-medium text-success-on">
          <CircleCheck className="size-4" aria-hidden /> Ready
        </span>
        <span className="inline-flex items-center gap-1.5 rounded-full bg-danger-container px-3 py-1 text-sm font-medium text-danger-on">
          <OctagonAlert className="size-4" aria-hidden /> Blocker
        </span>
        <span className="inline-flex items-center gap-1.5 rounded-full bg-review-container px-3 py-1 text-sm font-medium text-review-on">
          <Eye className="size-4" aria-hidden /> Needs review
        </span>
        <span className="inline-flex items-center gap-1.5 rounded-full bg-unknown-container px-3 py-1 text-sm font-medium text-unknown-on">
          <CircleHelp className="size-4" aria-hidden /> Unknown
        </span>
        <span className="inline-flex items-center gap-1.5 rounded-full bg-review-container px-3 py-1 text-sm font-medium text-review-on">
          <Sparkles className="size-4" aria-hidden /> AI-generated
        </span>
      </div>

      <div className="mt-10 rounded-2xl border bg-card p-6">
        <h2 className="text-xl font-semibold">Gemini connection</h2>
        <p className="mt-1 text-sm text-muted-foreground">Sends one real request through the backend.</p>
        <Button className="mt-4" onClick={ping} disabled={loading}>
          {loading ? "Checking…" : "Test Gemini"}
        </Button>
        {result && <pre className="mt-4 whitespace-pre-wrap rounded-lg bg-muted p-4 font-sans text-sm">{result}</pre>}
      </div>
    </main>
  );
}
