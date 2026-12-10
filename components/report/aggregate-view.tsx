import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { AggregateContent } from "@/lib/report/types";
import { formatDateTime } from "@/lib/format";

function ScoreBar({ score }: { score: number | null }) {
  return (
    <div className="h-2.5 w-full overflow-hidden rounded-full bg-muted" aria-hidden>
      {score !== null && <div className="h-full rounded-full bg-primary" style={{ width: `${score}%` }} />}
    </div>
  );
}

/** Association-wide anonymized results. Never shows a single organization's values. */
export function AggregateView({ content: c }: { content: AggregateContent }) {
  return (
    <div className="grid gap-6">
      {c.placeholder && (
        <p className="rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900">
          Preview: questions and scoring are samples while the final assessment methodology is being prepared.
        </p>
      )}
      <div className="grid gap-4 sm:grid-cols-4">
        {[
          { label: "Average score", value: c.overall.score ?? "—", hint: c.overall.band ?? undefined },
          { label: "Organizations", value: c.orgCount },
          { label: "Respondents", value: c.respondentCount },
          { label: "Avg. response rate", value: `${c.avgResponseRate}%` },
        ].map((s) => (
          <Card key={s.label}>
            <CardContent className="grid gap-1">
              <span className="text-sm font-medium text-muted-foreground">{s.label}</span>
              <span className="font-heading text-3xl font-bold tabular-nums">{s.value}</span>
              {s.hint && <span className="text-xs text-muted-foreground">{s.hint}</span>}
            </CardContent>
          </Card>
        ))}
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="font-heading text-xl">Average by area</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4">
          {c.sections.map((s) => (
            <div key={s.key} className="grid gap-1.5">
              <div className="flex justify-between gap-2">
                <span className="font-semibold">{s.title}</span>
                <span className="font-heading font-bold tabular-nums">{s.score ?? "—"}</span>
              </div>
              <ScoreBar score={s.score} />
            </div>
          ))}
        </CardContent>
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        {c.breakdowns.map((b) => (
          <Card key={b.dimension}>
            <CardHeader>
              <CardTitle className="font-heading text-base">{b.title}</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-3">
              {b.groups.map((g) => (
                <div key={g.key} className="grid gap-1">
                  <div className="flex justify-between gap-2 text-sm">
                    <span className="font-medium">{g.label}</span>
                    {g.n !== null && (
                      <span className="tabular-nums text-muted-foreground">
                        {g.score ?? "—"} · {g.n} people, {g.orgs} orgs
                      </span>
                    )}
                  </div>
                  {g.n !== null && <ScoreBar score={g.score} />}
                </div>
              ))}
            </CardContent>
          </Card>
        ))}
      </div>

      {c.choices.map((q) => (
        <Card key={q.questionId}>
          <CardHeader>
            <CardTitle className="font-heading text-base">{q.prompt}</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-2">
            {q.options.map((o) => (
              <div key={o.label} className="grid grid-cols-[10rem_1fr_3rem] items-center gap-2 text-sm">
                <span>{o.label}</span>
                <ScoreBar score={o.pct} />
                <span className="text-right tabular-nums">{o.pct}%</span>
              </div>
            ))}
          </CardContent>
        </Card>
      ))}

      <ul className="grid gap-1 text-xs text-muted-foreground">
        {c.notes.map((n) => (
          <li key={n}>• {n}</li>
        ))}
        <li>
          • A group is shown only when it includes at least {c.minOrgGroupSize} organizations and {c.minRespondentGroupSize} people. Updated{" "}
          {formatDateTime(c.computedAt)}.
        </li>
      </ul>
    </div>
  );
}
