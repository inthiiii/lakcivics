"use client";

import { useEffect, useState } from "react";
import { API_URL, type Lang } from "@/lib/api";

export type Text = Record<Lang, string>;
export type Question = {
  id: string;
  type: "number" | "bool" | "choice";
  label: Text;
  hint: Text | null;
  min: number | null;
  max: number | null;
  options: { value: string; label: Text }[];
};
export type Service = {
  id: string;
  status: "live" | "draft";
  icon: string;
  name: Text;
  summary: Text;
  department: string;
  department_url: string;
  questions: Question[];
  rule_count: number;
};

let cache: Promise<Service[]> | null = null;

/** The services the engine knows. Public, so the landing page can list them too. */
export function fetchServices(): Promise<Service[]> {
  cache ??= fetch(`${API_URL}/services`)
    .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
    .catch((e) => {
      cache = null;
      throw e;
    });
  return cache;
}

export function useServices() {
  const [services, setServices] = useState<Service[] | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    fetchServices().then(setServices).catch(() => setFailed(true));
  }, []);
  return { services, failed };
}

export function pick(text: Text | null | undefined, lang: Lang): string {
  if (!text) return "";
  return text[lang] || text.en;
}
