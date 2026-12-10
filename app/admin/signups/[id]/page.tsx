import { notFound } from "next/navigation";
import Link from "next/link";
import { SignupDetail } from "@/components/signups/signup-detail";
import { getSignup } from "@/lib/signups/queries";

export default async function AdminSignupPage({ params }: PageProps<"/admin/signups/[id]">) {
  const { id } = await params;
  const s = await getSignup(id);
  if (!s) notFound();
  return (
    <>
      <Link href="/admin/signups" className="mb-4 inline-block text-sm font-semibold text-muted-foreground hover:text-foreground">
        ← Sign-ups
      </Link>
      <SignupDetail s={s} orgHref={(orgId) => `/admin/organizations/${orgId}`} />
    </>
  );
}
