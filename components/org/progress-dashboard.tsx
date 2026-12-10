import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ROLE_LEVEL_LABELS, type RoleLevel } from "@/lib/roster/schema";
import type { Progress, ProgressRow } from "@/lib/survey/progress";

const pct = (c: number | null, n: number | null) => (n ? Math.round(((c ?? 0) / n) * 100) : 0);

function label(dim: ProgressRow["dimension"], key: string) {
  if (dim === "role_level") return ROLE_LEVEL_LABELS[key as RoleLevel] ?? key;
  if (dim === "workplace") return key === "field" ? "Field / property" : "Corporate";
  return key;
}

function Group({ title, rows, k }: { title: string; rows: ProgressRow[]; k: number }) {
  if (!rows.length) return null;
  return (
    <Card>
      <CardHeader>
        <CardTitle className="font-heading text-base">{title}</CardTitle>
      </CardHeader>
      <CardContent className="grid gap-3">
        {rows.map((r) => (
          <div key={r.group_key} className="grid gap-1">
            <div className="flex justify-between gap-2 text-sm">
              <span className="truncate font-medium">{label(r.dimension, r.group_key)}</span>
              <span className="shrink-0 tabular-nums text-muted-foreground">
                {r.invited === null ? `Fewer than ${k} people` : `${r.completed} of ${r.invited} · ${pct(r.completed, r.invited)}%`}
              </span>
            </div>
            {r.invited !== null && (
              <div className="h-2 overflow-hidden rounded-full bg-muted" aria-hidden>
                <div className="h-full rounded-full bg-primary transition-[width] duration-200 ease-out" style={{ width: `${pct(r.completed, r.invited)}%` }} />
              </div>
            )}
          </div>
        ))}
        {rows.some((r) => r.suppressed) && (
          <p className="text-xs text-muted-foreground">To protect confidentiality, groups smaller than {k} are combined or hidden.</p>
        )}
      </CardContent>
    </Card>
  );
}

/** Response progress (§3D.16), always respecting the minimum group size (§8). */
export function ProgressDashboard({ progress, k }: { progress: Progress; k: number }) {
  const o = progress.overall;
  if (!o || !o.invited) {
    return <p className="rounded-2xl border border-dashed bg-white px-6 py-10 text-center text-muted-foreground">No invitations have gone out yet.</p>;
  }
  return (
    <div className="grid gap-6">
      <div className="grid gap-4 sm:grid-cols-3">
        {[
          { label: "Response rate", value: `${pct(o.completed, o.invited)}%` },
          { label: "Completed", value: `${o.completed} of ${o.invited}` },
          { label: "In progress", value: `${(o.started ?? 0) - (o.completed ?? 0)}` },
        ].map((s) => (
          <Card key={s.label}>
            <CardContent className="grid gap-1">
              <span className="text-sm font-medium text-muted-foreground">{s.label}</span>
              <span className="font-heading text-3xl font-bold tabular-nums">{s.value}</span>
            </CardContent>
          </Card>
        ))}
      </div>
      <div className="grid gap-6 lg:grid-cols-3">
        <Group title="By location" rows={progress.byLocation} k={k} />
        <Group title="By role level" rows={progress.byRoleLevel} k={k} />
        <Group title="Corporate vs. field" rows={progress.byWorkplace} k={k} />
      </div>
    </div>
  );
}
