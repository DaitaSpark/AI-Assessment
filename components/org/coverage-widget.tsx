import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { Coverage } from "@/lib/roster/coverage";

function Bar({ value, max, tone = "bg-primary" }: { value: number; max: number; tone?: string }) {
  const pct = max ? Math.round((value / max) * 100) : 0;
  return (
    <div className="h-2 w-full overflow-hidden rounded-full bg-muted" aria-hidden>
      <div className={`h-full rounded-full ${tone} transition-[width] duration-200 ease-out`} style={{ width: `${pct}%` }} />
    </div>
  );
}

/** Live representation coverage (§3C.12): corporate vs. field, role level, location. */
export function CoverageWidget({ coverage, compact = false }: { coverage: Coverage; compact?: boolean }) {
  const c = coverage;
  return (
    <Card aria-labelledby="coverage-title">
      <CardHeader>
        <CardTitle id="coverage-title" className="font-heading text-lg">
          Representation coverage
        </CardTitle>
        <p className="text-sm text-muted-foreground">
          {c.participants} survey {c.participants === 1 ? "participant" : "participants"}
        </p>
      </CardHeader>
      <CardContent className="grid gap-5">
        {c.warnings.length > 0 ? (
          <ul className="grid gap-2" aria-label="Coverage warnings">
            {c.warnings.map((w) => (
              <li key={w.code} className="rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-900">
                ⚠ {w.message}
              </li>
            ))}
          </ul>
        ) : (
          c.participants > 0 && (
            <p className="rounded-xl bg-emerald-50 px-3 py-2 text-sm text-emerald-900">✓ Good representation across the organization.</p>
          )
        )}

        <div className="grid gap-2">
          <div className="flex justify-between text-sm font-medium">
            <span>Field</span>
            <span className="tabular-nums">
              {c.field} · {Math.round(c.fieldShare * 100)}%
            </span>
          </div>
          <Bar value={c.field} max={c.participants} tone="bg-[var(--brand-magenta,#d72abf)]" />
          <div className="flex justify-between text-sm font-medium">
            <span>Corporate</span>
            <span className="tabular-nums">{c.corporate}</span>
          </div>
          <Bar value={c.corporate} max={c.participants} />
        </div>

        <div className="grid gap-2">
          <h3 className="text-sm font-bold">By role level</h3>
          {c.byRoleLevel.map((r) => (
            <div key={r.level} className="grid grid-cols-[8rem_1fr_2.5rem] items-center gap-2 text-sm">
              <span>{r.label}</span>
              <Bar value={r.count} max={c.participants} tone="bg-[var(--brand-blue,#1756d7)]" />
              <span className="text-right tabular-nums">{r.count}</span>
            </div>
          ))}
        </div>

        {!compact && c.byLocation.length > 0 && (
          <div className="grid gap-2">
            <h3 className="text-sm font-bold">By location</h3>
            <ul className="grid gap-1 text-sm">
              {c.byLocation.slice(0, 12).map((l) => (
                <li key={l.location} className="flex justify-between gap-2">
                  <span className="truncate">{l.location}</span>
                  <span className="shrink-0 tabular-nums text-muted-foreground">
                    {l.count} ({l.field} field)
                  </span>
                </li>
              ))}
              {c.byLocation.length > 12 && <li className="text-muted-foreground">+{c.byLocation.length - 12} more locations</li>}
            </ul>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
