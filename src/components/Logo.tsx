import { ShieldCheck } from "lucide-react";
import Link from "next/link";

export function Logo({ href = "/" }: { href?: string }) {
  return (
    <Link href={href} className="flex items-center gap-2 font-semibold tracking-tight">
      <span className="grid size-8 place-items-center rounded-lg bg-primary/15 text-primary">
        <ShieldCheck className="size-5" />
      </span>
      CloudAudit
    </Link>
  );
}
