"use client";
import { Loader2 } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { toast } from "sonner";
import { AuthShell } from "@/components/AuthShell";
import { Button } from "@/components/ui/button";
import { FieldError, Input, Label } from "@/components/ui/input";
import { errMsg, fieldErrors } from "@/components/ui/utils";

function ResetForm() {
  const router = useRouter();
  const token = useSearchParams().get("token") ?? "";
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    if (fd.get("password") !== fd.get("confirm")) return setErrors({ confirm: "Passwords don't match" });
    setBusy(true);
    setErrors({});
    setFormError(null);
    const res = await fetch("/api/auth/reset-password", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token, password: fd.get("password") }),
    }).catch(() => null);
    const body = res ? await res.json().catch(() => null) : null;
    setBusy(false);
    if (!res?.ok) {
      const fe = fieldErrors(body);
      if (fe.password) return setErrors({ password: fe.password });
      return setFormError(errMsg(body, "Reset failed"));
    }
    toast.success("Password changed. Other devices have been signed out.");
    router.push("/dashboard");
    router.refresh();
  }

  if (!token) return <p className="text-sm text-critical">This link is missing its token. <Link href="/forgot-password" className="underline">Request a new one</Link>.</p>;

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4">
      <div className="space-y-1.5">
        <Label htmlFor="password">New password</Label>
        <Input id="password" name="password" type="password" autoComplete="new-password" placeholder="At least 8 characters"
          aria-invalid={!!errors.password} aria-describedby="password-error" />
        <FieldError id="password-error">{errors.password}</FieldError>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="confirm">Confirm new password</Label>
        <Input id="confirm" name="confirm" type="password" autoComplete="new-password" aria-invalid={!!errors.confirm} aria-describedby="confirm-error" />
        <FieldError id="confirm-error">{errors.confirm}</FieldError>
      </div>
      {formError && (
        <p role="alert" className="rounded-md border border-critical/30 bg-critical/10 px-3 py-2 text-sm text-critical">
          {formError} <Link href="/forgot-password" className="underline">Request a new link</Link>.
        </p>
      )}
      <Button disabled={busy} className="w-full" size="lg">{busy && <Loader2 className="animate-spin" />} Set new password</Button>
    </form>
  );
}

export default function Page() {
  return (
    <AuthShell title="Choose a new password" description="This signs you out on every other device.">
      <Suspense><ResetForm /></Suspense>
    </AuthShell>
  );
}
