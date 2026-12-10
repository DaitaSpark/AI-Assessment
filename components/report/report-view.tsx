import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { ReportContent } from "@/lib/report/types";
import { formatSurveyDate } from "@/lib/dates";

const LIKERT = ["Strongly disagree", "Disagree", "Neutral", "Agree", "Strongly agree"];
const LIKERT_TONES = ["bg-red-400", "bg-orange-300", "bg-slate-300", "bg-emerald-300", "bg-emerald-500"];

function ScoreBar({ score }: { score: number | null }) {
  return (
    <div className="h-2.5 w-full overflow-hidden rounded-full bg-muted" aria-hidden>
      {score !== null && <div className="h-full rounded-full bg-primary" style={{ width: `${score}%` }} />}
    </div>
  );
}

/**
 * Renders a stored report. Pure presentation: no scoring logic here (that's
 * in the server-only methodology module and already baked into `content`).
 */
export function ReportView({
  content: c,
  executiveSummary,
  recommendations,
  showComments,
}: {
  content: ReportContent;
  executiveSummary: string;
  recommendations: string;
  showComments: boolean;
}) {
  return (
    <article className="grid gap-6 print:gap-4">
      {c.placeholder && (
        <p className="rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900">
          Preview report: the questions and scoring used here are samples while the final assessment methodology is being prepared.
        </p>
      )}

      <div className="grid gap-4 sm:grid-cols-3">
        <Card>
          <CardContent className="grid gap-1">
            <span className="text-sm font-medium text-muted-foreground">Overall score</span>
            <span className="font-heading text-4xl font-bold tabular-nums">{c.overall.score ?? "—"}</span>
            {c.overall.band && <span className="text-sm text-muted-foreground">{c.overall.band}</span>}
          </CardContent>
        </Card>
        <Card>
          <CardContent className="grid gap-1">
            <span className="text-sm font-medium text-muted-foreground">Responses</span>
            <span className="font-heading text-4xl font-bold tabular-nums">
              {c.participation.completed}
              <span className="text-xl text-muted-foreground"> / {c.participation.invited}</span>
            </span>
            <span className="text-sm text-muted-foreground">{c.participation.responseRate}% response rate</span>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="grid gap-1">
            <span className="text-sm font-medium text-muted-foreground">Survey window</span>
            <span className="font-heading text-lg font-bold">
              {formatSurveyDate(c.window.start)} – {formatSurveyDate(c.window.end)}
            </span>
          </CardContent>
        </Card>
      </div>

      {executiveSummary.trim() && (
        <Card>
          <CardHeader>
            <CardTitle className="font-heading text-xl">Executive summary</CardTitle>
          </CardHeader>
          <CardContent className="whitespace-pre-line text-base leading-relaxed">{executiveSummary}</CardContent>
        </Card>
      )}

      <Card className="break-inside-avoid">
        <CardHeader>
          <CardTitle className="font-heading text-xl">Results by area</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-5">
          {c.sections.map((s) => (
            <div key={s.key} className="grid gap-2">
              <div className="flex justify-between gap-2">
                <span className="font-semibold">{s.title}</span>
                <span className="font-heading font-bold tabular-nums">{s.score ?? "—"}</span>
              </div>
              <ScoreBar score={s.score} />
              <div className="flex h-3 overflow-hidden rounded-full" role="img" aria-label={`Answer distribution: ${s.distribution.map((p, i) => `${LIKERT[i]} ${p}%`).join(", ")}`}>
                {s.distribution.map((p, i) => (
                  <div key={i} className={LIKERT_TONES[i]} style={{ width: `${p}%` }} />
                ))}
              </div>
            </div>
          ))}
          <div className="flex flex-wrap gap-3 text-xs text-muted-foreground" aria-hidden>
            {LIKERT.map((l, i) => (
              <span key={l} className="flex items-center gap-1">
                <span className={`inline-block size-2.5 rounded-full ${LIKERT_TONES[i]}`} />
                {l}
              </span>
            ))}
          </div>
        </CardContent>
      </Card>

      {c.breakdowns.length > 0 && (
        <div className="grid gap-6 lg:grid-cols-3">
          {c.breakdowns.map((b) => (
            <Card key={b.dimension} className="break-inside-avoid">
              <CardHeader>
                <CardTitle className="font-heading text-base">{b.title}</CardTitle>
              </CardHeader>
              <CardContent className="grid gap-3">
                {b.groups.map((g) => (
                  <div key={g.key} className="grid gap-1">
                    <div className="flex justify-between gap-2 text-sm">
                      <span className="truncate font-medium">{g.label}</span>
                      <span className="shrink-0 tabular-nums text-muted-foreground">
                        {g.n === null ? `fewer than ${c.minGroupSize}` : `${g.score ?? "—"} · n=${g.n}`}
                      </span>
                    </div>
                    {g.n !== null && <ScoreBar score={g.score} />}
                  </div>
                ))}
              </CardContent>
            </Card>
          ))}
        </div>
      )}
      <p className="text-xs text-muted-foreground">
        To protect confidentiality, no group with fewer than {c.minGroupSize} respondents is shown on its own; smaller groups are combined into “Other groups”.
      </p>

      {c.choices.map((q) => (
        <Card key={q.questionId} className="break-inside-avoid">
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

      {recommendations.trim() && (
        <Card>
          <CardHeader>
            <CardTitle className="font-heading text-xl">Recommendations</CardTitle>
          </CardHeader>
          <CardContent className="whitespace-pre-line text-base leading-relaxed">{recommendations}</CardContent>
        </Card>
      )}

      {showComments && c.comments.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="font-heading text-xl">In their own words</CardTitle>
            <p className="text-sm text-muted-foreground">Comments are shown in random order without names.</p>
          </CardHeader>
          <CardContent>
            <ul className="grid gap-2">
              {c.comments.map((t, i) => (
                <li key={i} className="rounded-xl bg-muted/60 px-4 py-3 text-sm">
                  “{t}”
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}

      {c.notes.length > 0 && (
        <ul className="grid gap-1 text-xs text-muted-foreground">
          {c.notes.map((n) => (
            <li key={n}>• {n}</li>
          ))}
        </ul>
      )}
    </article>
  );
}
