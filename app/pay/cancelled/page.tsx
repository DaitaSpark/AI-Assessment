import { Logo } from "@/components/brand/logo";

export const metadata = { title: "Payment not completed", robots: { index: false } };

export default function PayCancelledPage() {
  return (
    <main className="mx-auto grid min-h-dvh w-full max-w-lg content-center gap-4 px-6 text-center">
      <Logo className="mx-auto h-10" />
      <h1 className="font-heading text-3xl font-bold">Payment not completed</h1>
      <p className="text-lg text-muted-foreground">No charge was made. You can use the same link again, or reply to our email and we&apos;ll help.</p>
    </main>
  );
}
