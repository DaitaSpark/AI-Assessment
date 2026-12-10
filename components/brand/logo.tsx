import Image from "next/image";
import { cn } from "@/lib/utils";

/** DAIta Spark logo (platform default brand). */
export function Logo({ className, priority }: { className?: string; priority?: boolean }) {
  return (
    <Image
      src="/brand/daitaspark-logo.png"
      alt="DAIta Spark — Transform thru AI"
      width={402}
      height={206}
      priority={priority}
      className={cn("h-10 w-auto", className)}
    />
  );
}
