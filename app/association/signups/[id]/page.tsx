import { notFound } from "next/navigation";
import Link from "next/link";
import { SignupDetail } from "@/components/signups/signup-detail";
import { getSignup } from "@/lib/signups/queries";
import { requireAssociationAdmin } from "@/lib/auth/session";

export default async function AssociationSignupPage({ params }: PageProps<"/association/signups/[id]">) {
  await requireAssociationAdmin();
  const { id } = await params;
  const s = await getSignup(id); // RLS limits to this admin's association
  if (!s) notFound();
  return (
    <>
      <Link href="/association/signups" className="mb-4 inline-block text-sm font-semibold text-muted-foreground hover:text-foreground">
        ← Sign-ups
      </Link>
      <SignupDetail s={s} />
    </>
  );
}
