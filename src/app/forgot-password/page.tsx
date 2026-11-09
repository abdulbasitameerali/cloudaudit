"use client";
import { Loader2, MailCheck } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { AuthShell } from "@/components/AuthShell";
import { Button } from "@/components/ui/button";
import { FieldError, Input, Label } from "@/components/ui/input";
import { errMsg, fieldErrors } from "@/components/ui/utils";

export default function ForgotPassword() {
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const email = new FormData(e.currentTarget).get("email");
    const res = await fetch("/api/auth/forgot-password", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email }) }).catch(() => null);
    const body = res ? await res.json().catch(() => null) : null;
    setBusy(false);
    if (!res?.ok) return setError(fieldErrors(body).email ?? errMsg(body, "Request failed"));
    setDone(body.message);
  }

  return (
    <AuthShell title="Reset your password" description="We'll email you a link to choose a new password.">
      {done ? (
        <div className="space-y-4">
          <p className="flex items-start gap-2 text-sm"><MailCheck className="mt-0.5 size-5 shrink-0 text-good" /> {done}</p>
          <Button asChild variant="outline" className="w-full"><Link href="/login">Back to log in</Link></Button>
        </div>
      ) : (
        <form onSubmit={onSubmit} noValidate className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="email">Email</Label>
            <Input id="email" name="email" type="email" autoComplete="email" aria-invalid={!!error} aria-describedby="email-error" />
            <FieldError id="email-error">{error ?? undefined}</FieldError>
          </div>
          <Button disabled={busy} className="w-full" size="lg">{busy && <Loader2 className="animate-spin" />} Send reset link</Button>
          <p className="text-center text-sm text-muted-foreground"><Link href="/login" className="text-primary hover:underline">Back to log in</Link></p>
        </form>
      )}
    </AuthShell>
  );
}
