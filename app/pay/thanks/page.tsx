import { Logo } from "@/components/brand/logo";

export const metadata = { title: "Payment received", robots: { index: false } };

export default function PayThanksPage() {
  return (
    <main className="mx-auto grid min-h-dvh w-full max-w-lg content-center gap-4 px-6 text-center">
      <Logo className="mx-auto h-10" />
      <h1 className="font-heading text-3xl font-bold">Thank you — payment received</h1>
      <p className="text-lg text-muted-foreground">
        We&apos;ll confirm by email. Your point person will receive their invitation to set up the assessment shortly.
      </p>
    </main>
  );
}
