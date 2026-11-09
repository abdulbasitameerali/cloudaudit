"use client";
import { Loader2 } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { LegalFooterLinks } from "./LegalPage";
import { Logo } from "./Logo";
import { ThemeToggle } from "./ThemeToggle";
import { Button } from "./ui/button";
import { Card } from "./ui/card";
import { FieldError, Input, Label } from "./ui/input";
import { errMsg, fieldErrors } from "./ui/utils";

export function AuthForm({ mode }: { mode: "login" | "signup" }) {
  const router = useRouter();
  const params = useSearchParams();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const isLogin = mode === "login";

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setErrors({});
    setFormError(null);
    const fd = new FormData(e.currentTarget);
    const res = await fetch(`/api/auth/${mode}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: fd.get("email"), password: fd.get("password") }),
    }).catch(() => null);
    if (!res?.ok) {
      setBusy(false);
      const body = res ? await res.json().catch(() => null) : null;
      const fe = fieldErrors(body);
      setErrors(fe);
      // 400 validation errors are shown inline on the field; anything else (401, 409, 500) above the button.
      if (Object.keys(fe).length === 0) {
        const msg = errMsg(body, res ? "Request failed" : "Network error, please try again");
        if (res?.status === 409) setErrors({ email: msg });
        else setFormError(msg);
      }
      return;
    }
    toast.success(isLogin ? "Welcome back" : "Account created");
    const next = params.get("next");
    router.push(next?.startsWith("/") && !next.startsWith("//") ? next : "/dashboard");
    router.refresh();
  }

  return (
    <div className="relative flex min-h-screen flex-col">
      <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-80 bg-[radial-gradient(ellipse_at_top,var(--primary)_0%,transparent_70%)] opacity-15" />
      <header className="relative flex items-center justify-between p-4 sm:px-6">
        <Logo />
        <ThemeToggle />
      </header>
      <main className="relative flex flex-1 items-center justify-center px-4 pb-16">
        <Card className="w-full max-w-sm p-6 sm:p-8">
          <h1 className="text-xl font-semibold tracking-tight">{isLogin ? "Log in to CloudAudit" : "Create your account"}</h1>
          <p className="mt-1 text-sm text-muted-foreground">{isLogin ? "Welcome back. Enter your details." : "Start scanning your cloud in under a minute."}</p>
          <form onSubmit={onSubmit} noValidate className="mt-6 space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="email">Email</Label>
              <Input id="email" name="email" type="email" autoComplete="email" placeholder="you@university.edu"
                aria-invalid={!!errors.email} aria-describedby="email-error" />
              <FieldError id="email-error">{errors.email}</FieldError>
            </div>
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <Label htmlFor="password">Password</Label>
                {isLogin && <Link href="/forgot-password" className="text-xs text-primary hover:underline">Forgot password?</Link>}
              </div>
              <Input id="password" name="password" type="password" autoComplete={isLogin ? "current-password" : "new-password"}
                placeholder={isLogin ? "" : "At least 8 characters"} aria-invalid={!!errors.password} aria-describedby="password-error" />
              <FieldError id="password-error">{errors.password}</FieldError>
            </div>
            {formError && <p role="alert" className="rounded-md border border-critical/30 bg-critical/10 px-3 py-2 text-sm text-critical">{formError}</p>}
            <Button disabled={busy} className="w-full" size="lg">
              {busy && <Loader2 className="animate-spin" />}
              {isLogin ? "Log in" : "Create account"}
            </Button>
          </form>
          <p className="mt-6 text-center text-sm text-muted-foreground">
            {isLogin ? "No account? " : "Have an account? "}
            <Link href={isLogin ? "/signup" : "/login"} className="font-medium text-primary hover:underline">{isLogin ? "Sign up" : "Log in"}</Link>
          </p>
          {!isLogin && (
            <p className="mt-4 text-center text-xs text-muted-foreground">
              By creating an account you agree to the <Link href="/terms" className="underline hover:text-foreground">Terms</Link> and <Link href="/privacy" className="underline hover:text-foreground">Privacy Policy</Link>.
            </p>
          )}
        </Card>
      </main>
      <footer className="relative pb-6 text-center text-xs text-muted-foreground">
        <LegalFooterLinks />
      </footer>
    </div>
  );
}
