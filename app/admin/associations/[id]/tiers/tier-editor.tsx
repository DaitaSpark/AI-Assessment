"use client";

import { useActionState, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { FormMessage, SubmitButton } from "@/components/forms";
import { initialActionState } from "@/lib/forms";
import { formatMoney } from "@/lib/format";
import { tierRanges, validateTiers, type Tier } from "@/lib/pricing/tiers";
import { saveTiers } from "../../actions";

type Row = { key: string; id?: string; label: string; maxOrgs: string; unlimited: boolean; price: string; currency: string };

let counter = 0;
const newKey = () => `row-${++counter}`;

function toRows(tiers: Tier[]): Row[] {
  if (tiers.length === 0) {
    return [
      { key: newKey(), label: "Founding members", maxOrgs: "50", unlimited: false, price: "0", currency: "USD" },
      { key: newKey(), label: "Standard", maxOrgs: "", unlimited: true, price: "0", currency: "USD" },
    ];
  }
  return tiers.map((t) => ({
    key: newKey(),
    id: t.id,
    label: t.label,
    maxOrgs: t.maxOrgs == null ? "" : String(t.maxOrgs),
    unlimited: t.maxOrgs == null,
    price: (t.priceCents / 100).toFixed(2).replace(/\.00$/, ""),
    currency: t.currency,
  }));
}

function toTiers(rows: Row[]): Tier[] {
  return rows.map((r) => ({
    id: r.id,
    label: r.label,
    maxOrgs: r.unlimited ? null : Number(r.maxOrgs),
    priceCents: Math.round(Number(r.price || "0") * 100),
    currency: r.currency || "USD",
  }));
}

export function TierEditor({ associationId, initial, enrolled }: { associationId: string; initial: Tier[]; enrolled: number }) {
  const [rows, setRows] = useState<Row[]>(() => toRows(initial));
  const [state, action] = useActionState(saveTiers, initialActionState);
  const tiers = useMemo(() => toTiers(rows), [rows]);
  const { errors, warnings } = validateTiers(tiers);
  const ranges = errors.length ? [] : tierRanges(tiers);

  const update = (key: string, patch: Partial<Row>) =>
    setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  const move = (i: number, dir: -1 | 1) =>
    setRows((rs) => {
      const j = i + dir;
      if (j < 0 || j >= rs.length) return rs;
      const copy = [...rs];
      [copy[i], copy[j]] = [copy[j], copy[i]];
      return copy;
    });

  return (
    <form action={action} className="grid gap-4">
      <input type="hidden" name="associationId" value={associationId} />
      <input type="hidden" name="tiers" value={JSON.stringify(tiers)} />
      <FormMessage state={state} />

      <div className="grid gap-3">
        {rows.map((r, i) => {
          const range = ranges[i];
          return (
            <div key={r.key} className="grid items-end gap-3 rounded-lg border bg-white p-3 md:grid-cols-[2rem_1fr_10rem_9rem_7rem_auto]">
              <span className="pb-2 font-heading text-lg font-bold text-primary">{i + 1}</span>
              <label className="grid gap-1 text-xs font-medium">
                Label
                <Input value={r.label} onChange={(e) => update(r.key, { label: e.target.value })} className="h-9" />
              </label>
              <div className="grid gap-1 text-xs font-medium">
                Organizations in tier
                <div className="flex items-center gap-2">
                  <Input
                    type="number"
                    min={1}
                    value={r.unlimited ? "" : r.maxOrgs}
                    disabled={r.unlimited}
                    placeholder={r.unlimited ? "Unlimited" : ""}
                    onChange={(e) => update(r.key, { maxOrgs: e.target.value })}
                    className="h-9"
                    aria-label="Organizations in tier"
                  />
                </div>
                <label className="flex items-center gap-1.5 font-normal">
                  <input type="checkbox" checked={r.unlimited} onChange={(e) => update(r.key, { unlimited: e.target.checked })} className="accent-primary" />
                  Unlimited
                </label>
              </div>
              <label className="grid gap-1 text-xs font-medium">
                Price
                <Input type="number" min={0} step="0.01" value={r.price} onChange={(e) => update(r.key, { price: e.target.value })} className="h-9" />
              </label>
              <label className="grid gap-1 text-xs font-medium">
                Currency
                <Input value={r.currency} maxLength={3} onChange={(e) => update(r.key, { currency: e.target.value.toUpperCase() })} className="h-9 uppercase" />
              </label>
              <div className="flex gap-1 pb-0.5">
                <Button type="button" variant="ghost" size="icon-sm" onClick={() => move(i, -1)} disabled={i === 0} aria-label="Move up">↑</Button>
                <Button type="button" variant="ghost" size="icon-sm" onClick={() => move(i, 1)} disabled={i === rows.length - 1} aria-label="Move down">↓</Button>
                <Button type="button" variant="ghost" size="icon-sm" onClick={() => setRows((rs) => rs.filter((x) => x.key !== r.key))} disabled={rows.length === 1} aria-label="Remove tier">✕</Button>
              </div>
              {range && (
                <p className="text-xs text-muted-foreground md:col-span-6 md:col-start-2">
                  Enrollments #{range.from}
                  {range.to == null ? " onward" : `–${range.to}`} pay {formatMoney(range.priceCents, range.currency)}
                  {enrolled >= range.from && (range.to == null || enrolled <= range.to) ? " · next sign-up lands here" : ""}
                </p>
              )}
            </div>
          );
        })}
      </div>

      <div>
        <Button
          type="button"
          variant="outline"
          className="h-9"
          onClick={() => setRows((rs) => [...rs, { key: newKey(), label: `Tier ${rs.length + 1}`, maxOrgs: "", unlimited: true, price: "0", currency: "USD" }])}
        >
          Add tier
        </Button>
      </div>

      {errors.length > 0 && (
        <ul className="list-disc rounded-lg bg-destructive/10 py-2 pl-8 text-sm text-destructive">
          {errors.map((e) => <li key={e}>{e}</li>)}
        </ul>
      )}
      {warnings.length > 0 && (
        <ul className="list-disc rounded-lg bg-amber-50 py-2 pl-8 text-sm text-amber-900">
          {warnings.map((w) => <li key={w}>{w}</li>)}
        </ul>
      )}

      <div>
        <SubmitButton className="h-9 font-semibold" disabled={errors.length > 0}>
          Save tiers
        </SubmitButton>
      </div>
    </form>
  );
}
