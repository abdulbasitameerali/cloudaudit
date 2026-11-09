"use client";
import { Loader2, MailWarning } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "./ui/button";
import { errMsg } from "./ui/utils";

/** Shown on every app page until the user verifies their email. */
export function VerifyEmailBanner({ email }: { email: string }) {
  const [busy, setBusy] = useState(false);

  async function resend() {
    setBusy(true);
    const res = await fetch("/api/auth/resend-verification", { method: "POST" }).catch(() => null);
    setBusy(false);
    if (res?.ok) toast.success(`Verification email sent to ${email}`);
    else toast.error(errMsg(res ? await res.json().catch(() => null) : null, "Could not send the email"));
  }

  return (
    <div role="status" className="mb-6 flex flex-col gap-3 rounded-lg border border-medium/40 bg-medium/10 p-4 text-sm sm:flex-row sm:items-center">
      <MailWarning className="size-5 shrink-0 text-medium" />
      <p className="flex-1">
        <span className="font-semibold">Verify your email.</span>{" "}
        <span className="text-muted-foreground">We sent a link to {email}. You need a verified email to scan a live AWS account. Config uploads work now.</span>
      </p>
      <Button variant="outline" size="sm" disabled={busy} onClick={resend}>{busy && <Loader2 className="animate-spin" />} Resend email</Button>
    </div>
  );
}
