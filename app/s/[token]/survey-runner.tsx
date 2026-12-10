"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { cn } from "@/lib/utils";
import type { Answers, Question } from "@/lib/survey/instrument";
import { optOutAction, saveAnswersAction, submitSurveyAction, type SurveyActionResult } from "./actions";

type Props = {
  token: string;
  orgName: string;
  associationName: string;
  firstName: string;
  closesAt: string;
  questions: Question[];
  likert: { value: number; label: string }[];
  initialAnswers: Answers;
  placeholder: boolean;
};

const WELCOME = -1;

export function SurveyRunner({ token, orgName, associationName, firstName, closesAt, questions, likert, initialAnswers, placeholder }: Props) {
  const [answers, setAnswers] = useState<Answers>(initialAnswers);
  const [step, setStep] = useState<number>(WELCOME);
  const [done, setDone] = useState<null | "completed" | "opted_out" | "closed">(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const headingRef = useRef<HTMLHeadingElement>(null);
  const resumed = Object.keys(initialAnswers).length > 0;
  const total = questions.length;
  const review = step === total;
  const q = step >= 0 && step < total ? questions[step] : null;
  const answered = questions.filter((x) => answers[x.id] !== undefined).length;

  useEffect(() => {
    headingRef.current?.focus();
  }, [step, done]);

  function handle(r: SurveyActionResult, onOk: () => void) {
    if (r.ok) {
      setError(null);
      onOk();
    } else if (r.state === "completed") setDone("completed");
    else if (r.state === "closed" || r.state === "invalid" || r.state === "not_open") setDone("closed");
    else if (r.missing?.length) {
      setError("Please answer the remaining required questions.");
      setStep(questions.findIndex((x) => x.id === r.missing![0]));
    } else setError(r.error ?? "Something went wrong. Please try again.");
  }

  function next() {
    if (!q) return;
    if (q.required && answers[q.id] === undefined) {
      setError("Please choose an answer to continue.");
      return;
    }
    const value = answers[q.id];
    startTransition(async () => {
      const r = await saveAnswersAction(token, value === undefined ? {} : { [q.id]: value });
      handle(r, () => setStep((s) => s + 1));
    });
  }

  function submit() {
    startTransition(async () => {
      const r = await submitSurveyAction(token, answers);
      handle(r, () => setDone("completed"));
    });
  }

  function optOut() {
    if (!window.confirm("Opt out of this survey? You won't receive any more reminders.")) return;
    startTransition(async () => {
      const r = await optOutAction(token);
      handle(r, () => setDone("opted_out"));
    });
  }

  const set = (id: string, v: number | string) => {
    setError(null);
    setAnswers((a) => ({ ...a, [id]: v }));
  };

  if (done) {
    const copy = {
      completed: { title: "Thank you!", body: "Your responses have been recorded. We appreciate you taking the time to share your perspective." },
      opted_out: { title: "You've opted out", body: "No problem — you won't receive further reminders for this survey." },
      closed: { title: "This survey is no longer open", body: "Thank you for your interest." },
    }[done];
    return (
      <main className="mx-auto grid w-full max-w-lg flex-1 content-center gap-4 px-6 py-12 text-center motion-safe:animate-in motion-safe:fade-in motion-safe:duration-200">
        <div className="mx-auto grid size-16 place-items-center rounded-full text-3xl text-white" style={{ background: "var(--survey)" }} aria-hidden>
          ✓
        </div>
        <h1 ref={headingRef} tabIndex={-1} className="font-heading text-3xl font-bold outline-none">
          {copy.title}
        </h1>
        <p className="text-lg text-muted-foreground">{copy.body}</p>
      </main>
    );
  }

  return (
    <>
      <header className="sticky top-0 z-10 border-b bg-white/95 backdrop-blur">
        <div className="mx-auto w-full max-w-xl px-5 pb-3 pt-[max(0.75rem,env(safe-area-inset-top))]">
          <div className="flex items-center justify-between gap-3 text-sm">
            <span className="truncate font-semibold">{orgName}</span>
            {step >= 0 && (
              <span className="shrink-0 tabular-nums text-muted-foreground">{review ? "Review" : `${step + 1} of ${total}`}</span>
            )}
          </div>
          <div
            className="mt-2 h-1.5 overflow-hidden rounded-full bg-muted"
            role="progressbar"
            aria-label="Survey progress"
            aria-valuemin={0}
            aria-valuemax={total}
            aria-valuenow={Math.max(0, Math.min(step, total))}
          >
            <div
              className="h-full rounded-full transition-[width] duration-200 ease-out motion-reduce:transition-none"
              style={{ width: `${(Math.max(0, step) / total) * 100}%`, background: "var(--survey)" }}
            />
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-xl flex-1 px-5 pb-36 pt-8">
        {placeholder && (
          <p className="mb-6 rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-900">
            Preview survey: these are sample questions while the final assessment is being prepared.
          </p>
        )}

        {step === WELCOME && (
          <div className="grid gap-5 motion-safe:animate-in motion-safe:fade-in motion-safe:duration-200">
            <p className="text-sm font-bold uppercase tracking-[0.2em]" style={{ color: "var(--survey)" }}>
              AI Leadership Assessment
            </p>
            <h1 ref={headingRef} tabIndex={-1} className="font-heading text-3xl font-bold leading-tight outline-none sm:text-4xl">
              {firstName ? `Hi ${firstName} — ` : ""}we&apos;d value your perspective
            </h1>
            <p className="text-lg text-muted-foreground">
              {orgName} is taking part in the {associationName} AI Leadership Assessment. There are {total} short questions; it takes about 10 minutes.
            </p>
            <ul className="grid gap-3 rounded-2xl bg-white p-5 text-base shadow-sm">
              <li>🔒 Your answers are confidential — combined with others and never shown individually.</li>
              <li>💾 Your progress is saved as you go, so you can come back later.</li>
              <li>📅 The survey closes {closesAt}.</li>
            </ul>
            <button type="button" onClick={optOut} className="justify-self-start text-sm text-muted-foreground underline underline-offset-4">
              I&apos;d rather not take part
            </button>
          </div>
        )}

        {q && (
          <fieldset key={q.id} className="grid gap-6 motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-right-4 motion-safe:duration-200">
            <legend className="contents">
              <span className="block text-sm font-bold uppercase tracking-[0.15em] text-muted-foreground">{q.section}</span>
              <h1 ref={headingRef} tabIndex={-1} className="mt-2 font-heading text-2xl font-bold leading-snug outline-none sm:text-3xl">
                {q.prompt}
              </h1>
            </legend>

            {q.type === "likert" && (
              <div className="grid gap-2" role="radiogroup" aria-label={q.prompt}>
                {likert.map((o) => (
                  <OptionRow key={o.value} name={q.id} label={o.label} checked={answers[q.id] === o.value} onSelect={() => set(q.id, o.value)} />
                ))}
              </div>
            )}
            {q.type === "choice" && (
              <div className="grid gap-2" role="radiogroup" aria-label={q.prompt}>
                {q.options.map((o) => (
                  <OptionRow key={o.value} name={q.id} label={o.label} checked={answers[q.id] === o.value} onSelect={() => set(q.id, o.value)} />
                ))}
              </div>
            )}
            {q.type === "text" && (
              <textarea
                aria-label={q.prompt}
                rows={6}
                maxLength={q.maxLength}
                value={(answers[q.id] as string) ?? ""}
                onChange={(e) => set(q.id, e.target.value)}
                className="w-full rounded-2xl border bg-white p-4 text-lg outline-none focus-visible:ring-3 focus-visible:ring-[color:var(--survey)]/40"
                placeholder="Type your answer…"
              />
            )}
          </fieldset>
        )}

        {review && (
          <div className="grid gap-5 motion-safe:animate-in motion-safe:fade-in motion-safe:duration-200">
            <h1 ref={headingRef} tabIndex={-1} className="font-heading text-3xl font-bold outline-none">
              Ready to submit?
            </h1>
            <p className="text-lg text-muted-foreground">
              You answered {answered} of {total} questions. You can go back to change anything before submitting.
            </p>
          </div>
        )}

        {error && (
          <p role="alert" className="mt-6 rounded-xl bg-destructive/10 px-4 py-3 text-base text-destructive">
            {error}
          </p>
        )}
      </main>

      <div className="fixed inset-x-0 bottom-0 z-10 border-t bg-white/95 backdrop-blur">
        <div className="mx-auto flex w-full max-w-xl gap-3 px-5 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3">
          {step > WELCOME && (
            <button
              type="button"
              onClick={() => {
                setError(null);
                setStep((s) => s - 1);
              }}
              disabled={pending}
              className="h-14 rounded-2xl px-5 text-base font-semibold text-muted-foreground hover:bg-muted"
            >
              Back
            </button>
          )}
          <button
            type="button"
            disabled={pending}
            onClick={() => {
              if (step === WELCOME) {
                const firstOpen = resumed ? questions.findIndex((x) => answers[x.id] === undefined) : 0;
                setStep(firstOpen < 0 ? total : firstOpen);
              } else if (review) submit();
              else next();
            }}
            className="h-14 flex-1 rounded-2xl text-lg font-bold text-white shadow-sm transition-opacity duration-150 disabled:opacity-60"
            style={{ background: "var(--survey)" }}
          >
            {pending ? "Saving…" : step === WELCOME ? (resumed ? "Continue" : "Start") : review ? "Submit" : "Next"}
          </button>
        </div>
      </div>
    </>
  );
}

function OptionRow({ name, label, checked, onSelect }: { name: string; label: string; checked: boolean; onSelect: () => void }) {
  return (
    <label
      className={cn(
        "flex min-h-14 cursor-pointer items-center gap-4 rounded-2xl border-2 bg-white px-4 py-3 text-lg transition-colors duration-150 ease-out has-[:focus-visible]:ring-3 has-[:focus-visible]:ring-black/20",
        checked ? "border-[color:var(--survey)] font-semibold" : "border-transparent shadow-sm",
      )}
    >
      <input type="radio" name={name} checked={checked} onChange={onSelect} className="sr-only" />
      <span
        aria-hidden
        className={cn("grid size-6 shrink-0 place-items-center rounded-full border-2", checked ? "border-[color:var(--survey)]" : "border-muted-foreground/40")}
      >
        {checked && <span className="size-3 rounded-full" style={{ background: "var(--survey)" }} />}
      </span>
      {label}
    </label>
  );
}
