import type { Metadata } from "next";
import { openSurvey } from "@/lib/survey/participant";
import { QUESTIONS, INSTRUMENT_IS_PLACEHOLDER, LIKERT_OPTIONS } from "@/lib/survey/instrument";
import { formatSurveyDate } from "@/lib/dates";
import { Logo } from "@/components/brand/logo";
import { SurveyRunner } from "./survey-runner";

export const metadata: Metadata = {
  title: "Your survey",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

function Shell({ color, children }: { color?: string; children: React.ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col bg-muted" style={{ ["--survey" as string]: color ?? "#7932dc" }}>
      {children}
    </div>
  );
}

function Message({ title, body, color }: { title: string; body: string; color?: string }) {
  return (
    <Shell color={color}>
      <main className="mx-auto grid w-full max-w-lg flex-1 content-center gap-4 px-6 py-12 text-center">
        <Logo className="mx-auto h-10" />
        <h1 className="font-heading text-3xl font-bold">{title}</h1>
        <p className="text-lg text-muted-foreground">{body}</p>
      </main>
    </Shell>
  );
}

export default async function SurveyPage({ params }: PageProps<"/s/[token]">) {
  const { token } = await params;
  const s = await openSurvey(token);

  switch (s.state) {
    case "invalid":
      return <Message title="Link not recognized" body="This survey link isn't valid. Please use the link from your invitation email, or contact your organization's point person." />;
    case "completed":
      return <Message color={s.brandColor} title="Thank you!" body="Your responses have been recorded. We appreciate you taking the time to share your perspective." />;
    case "opted_out":
      return <Message color={s.brandColor} title="You've opted out" body="No problem — you won't receive further reminders for this survey." />;
    case "not_open":
      return <Message color={s.brandColor} title="Not open yet" body={`${s.orgName}'s survey opens ${formatSurveyDate(s.opensAt, true)}. Please come back then.`} />;
    case "closed":
      return <Message color={s.brandColor} title="This survey has closed" body={`${s.orgName}'s survey closed ${formatSurveyDate(s.closesAt)}. Thank you for your interest.`} />;
  }

  return (
    <Shell color={s.brandColor}>
      <SurveyRunner
        token={token}
        orgName={s.orgName ?? ""}
        associationName={s.associationName ?? ""}
        firstName={s.firstName ?? ""}
        closesAt={formatSurveyDate(s.closesAt, true)}
        questions={QUESTIONS}
        likert={LIKERT_OPTIONS.map((o) => ({ value: o.value, label: o.label }))}
        initialAnswers={s.answers ?? {}}
        placeholder={INSTRUMENT_IS_PLACEHOLDER}
      />
    </Shell>
  );
}
