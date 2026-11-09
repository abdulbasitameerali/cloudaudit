"use client";
import { CheckCircle2, Loader2, XCircle } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState } from "react";
import { AuthShell } from "@/components/AuthShell";
import { Button } from "@/components/ui/button";
import { errMsg } from "@/components/ui/utils";

function Verify() {
  const token = useSearchParams().get("token") ?? "";
  const [state, setState] = useState<{ status: "working" | "ok" | "error"; message?: string }>({ status: "working" });
  const sent = useRef(false); // React dev mode runs effects twice; the token is single-use.

  useEffect(() => {
    if (sent.current) return;
    sent.current = true;
    if (!token) return setState({ status: "error", message: "This link is missing its token." });
    fetch("/api/auth/verify-email", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token }) })
      .then(async (r) => (r.ok ? setState({ status: "ok" }) : setState({ status: "error", message: errMsg(await r.json().catch(() => null), "Verification failed") })))
      .catch(() => setState({ status: "error", message: "Network error, please try again." }));
  }, [token]);

  if (state.status === "working") return <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" /> Verifying…</p>;
  return (
    <div className="space-y-4">
      <p className="flex items-start gap-2 text-sm">
        {state.status === "ok" ? <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-good" /> : <XCircle className="mt-0.5 size-5 shrink-0 text-critical" />}
        {state.status === "ok" ? "Your email is verified. You can now scan live cloud accounts." : state.message}
      </p>
      <Button asChild className="w-full"><Link href="/dashboard">Go to dashboard</Link></Button>
    </div>
  );
}

export default function Page() {
  return (
    <AuthShell title="Verify your email">
      <Suspense><Verify /></Suspense>
    </AuthShell>
  );
}
