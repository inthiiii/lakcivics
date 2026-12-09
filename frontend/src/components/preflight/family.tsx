"use client";

import { Plus, Trash2, UserRound, Users } from "lucide-react";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";
import type { FamilyMember } from "@/lib/checks";
import { useI18n, type StringKey } from "@/lib/i18n";
import { cn } from "@/lib/utils";

const RELATIONS = ["child", "parent", "spouse", "sibling", "other"] as const;

export function useFamily() {
  const [members, setMembers] = useState<FamilyMember[]>([]);
  const reload = useCallback(() => api<FamilyMember[]>("/family").then(setMembers).catch(() => setMembers([])), []);
  useEffect(() => {
    void reload();
  }, [reload]);
  async function add(name: string, relation: string) {
    const m = await api<FamilyMember>("/family", { method: "POST", body: JSON.stringify({ name, relation }) });
    setMembers((all) => [...all, m]);
    return m;
  }
  async function remove(id: string) {
    await api<void>(`/family/${id}`, { method: "DELETE" });
    setMembers((all) => all.filter((m) => m.id !== id));
  }
  return { members, add, remove };
}

function AddMemberForm({ onAdd, onCancel }: { onAdd: (name: string, relation: string) => Promise<unknown>; onCancel: () => void }) {
  const { t } = useI18n();
  const [name, setName] = useState("");
  const [relation, setRelation] = useState<string>("child");
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    setBusy(true);
    try {
      await onAdd(name.trim(), relation);
      onCancel();
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <form onSubmit={submit} className="mt-3 flex flex-wrap items-end gap-2 rounded-xl bg-surface p-3">
      <label className="text-sm">
        <span className="block text-muted-foreground">{t("fam.name")}</span>
        <input
          value={name}
          maxLength={40}
          onChange={(e) => setName(e.target.value)}
          className="mt-1 h-10 w-40 rounded-lg border border-input bg-card px-3 outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
          autoFocus
        />
      </label>
      <label className="text-sm">
        <span className="block text-muted-foreground">{t("fam.relation")}</span>
        <select
          value={relation}
          onChange={(e) => setRelation(e.target.value)}
          className="mt-1 h-10 rounded-lg border border-input bg-card px-2 outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          {RELATIONS.map((r) => (
            <option key={r} value={r}>
              {t(`fam.rel.${r}` as StringKey)}
            </option>
          ))}
        </select>
      </label>
      <Button type="submit" disabled={busy || !name.trim()}>
        {t("fam.save")}
      </Button>
      <Button type="button" variant="ghost" onClick={onCancel}>
        {t("fam.cancel")}
      </Button>
      <p className="w-full text-xs text-muted-foreground">{t("fam.privacy")}</p>
    </form>
  );
}

/** "Who is this check for?": me, or a family member (with an inline add). */
export function FamilyPicker({ value, onChange }: { value: string; onChange: (id: string) => void }) {
  const { t } = useI18n();
  const { members, add } = useFamily();
  const [adding, setAdding] = useState(false);
  const chip = (active: boolean) =>
    cn(
      "inline-flex h-10 items-center gap-1.5 rounded-full border px-4 text-sm transition-colors focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none",
      active ? "border-brand bg-brand text-white" : "bg-card hover:border-brand/50",
    );
  return (
    <div>
      <p className="text-[0.95rem] font-medium text-ink">{t("fam.title")}</p>
      <div className="mt-3 flex flex-wrap gap-2" role="radiogroup" aria-label={t("fam.title")}>
        <button type="button" role="radio" aria-checked={value === ""} className={chip(value === "")} onClick={() => onChange("")}>
          <UserRound className="size-4" aria-hidden />
          {t("fam.me")}
        </button>
        {members.map((m) => (
          <button key={m.id} type="button" role="radio" aria-checked={value === m.id} className={chip(value === m.id)} onClick={() => onChange(m.id)}>
            {m.name}
            <span className={cn("text-xs", value === m.id ? "text-white/80" : "text-muted-foreground")}>· {t(`fam.rel.${m.relation}` as StringKey)}</span>
          </button>
        ))}
        {!adding && (
          <button type="button" className={cn(chip(false), "border-dashed text-muted-foreground")} onClick={() => setAdding(true)}>
            <Plus className="size-4" aria-hidden />
            {t("fam.add")}
          </button>
        )}
      </div>
      {adding && (
        <AddMemberForm
          onAdd={async (name, relation) => onChange((await add(name, relation)).id)}
          onCancel={() => setAdding(false)}
        />
      )}
    </div>
  );
}

/** Home: the family list, with add and remove (removing deletes their checks, after a confirm). */
export function FamilyCard() {
  const { t } = useI18n();
  const { members, add, remove } = useFamily();
  const [adding, setAdding] = useState(false);
  const [confirm, setConfirm] = useState<string | null>(null);
  return (
    <section className="rounded-3xl border bg-card p-6">
      <h2 className="flex items-center gap-2 text-lg font-semibold">
        <Users className="size-5 text-brand" aria-hidden />
        {t("fam.homeTitle")}
      </h2>
      <p className="mt-1 text-sm text-muted-foreground">{t("fam.homeSub")}</p>
      {members.length === 0 && !adding && <p className="mt-3 text-sm text-muted-foreground">{t("fam.empty")}</p>}
      <ul className="mt-3 space-y-2">
        {members.map((m) => (
          <li key={m.id} className="flex flex-wrap items-center gap-2 rounded-xl bg-surface px-3 py-2 text-sm">
            <UserRound className="size-4 text-muted-foreground" aria-hidden />
            <span className="font-medium">{m.name}</span>
            <span className="text-muted-foreground">· {t(`fam.rel.${m.relation}` as StringKey)}</span>
            <span className="flex-1" />
            {confirm === m.id ? (
              <span role="alertdialog" aria-label={t("fam.removeConfirm")} className="flex items-center gap-1">
                <span className="text-xs">{t("fam.removeConfirm")}</span>
                <Button size="sm" variant="ghost" onClick={() => setConfirm(null)}>
                  {t("fam.cancel")}
                </Button>
                <Button size="sm" variant="destructive" onClick={() => remove(m.id).catch((e: Error) => toast.error(e.message))}>
                  {t("fam.remove")}
                </Button>
              </span>
            ) : (
              <Button size="icon-sm" variant="ghost" aria-label={`${t("fam.remove")} ${m.name}`} onClick={() => setConfirm(m.id)}>
                <Trash2 aria-hidden />
              </Button>
            )}
          </li>
        ))}
      </ul>
      {adding ? (
        <AddMemberForm onAdd={add} onCancel={() => setAdding(false)} />
      ) : (
        <Button variant="outline" size="sm" className="mt-3" onClick={() => setAdding(true)}>
          <Plus aria-hidden />
          {t("fam.add")}
        </Button>
      )}
    </section>
  );
}
