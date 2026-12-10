import Link from "next/link";
import { Card, CardContent } from "@/components/ui/card";

export function StatCard({
  label,
  value,
  hint,
  href,
}: {
  label: string;
  value: string | number;
  hint?: string;
  href?: string;
}) {
  const body = (
    <Card className="h-full transition-shadow hover:shadow-md">
      <CardContent className="grid gap-1">
        <span className="text-sm font-medium text-muted-foreground">{label}</span>
        <span className="font-heading text-3xl font-bold tabular-nums">{value}</span>
        {hint && <span className="text-xs text-muted-foreground">{hint}</span>}
      </CardContent>
    </Card>
  );
  return href ? (
    <Link href={href} className="block rounded-xl focus-visible:outline-3">
      {body}
    </Link>
  ) : (
    body
  );
}
