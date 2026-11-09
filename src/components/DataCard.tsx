"use client";
import { Database, Download, Loader2, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "./ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "./ui/card";
import { FieldError, Input, Label } from "./ui/input";
import { errMsg, fieldErrors } from "./ui/utils";

/** Export my data / delete my account. */
export function DataCard() {
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | undefined>();

  async function onDelete(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError(undefined);
    const password = new FormData(e.currentTarget).get("password");
    const res = await fetch("/api/account", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ password }) }).catch(() => null);
    const body = res ? await res.json().catch(() => null) : null;
    setBusy(false);
    if (!res?.ok) return setError(fieldErrors(body).password ?? errMsg(body, "Could not delete the account"));
    toast.success("Your account and all its data were deleted");
    router.push("/");
    router.refresh();
  }

  return (
    <Card>
      <CardHeader>
        <div className="flex gap-3">
          <Database className="size-5 text-primary" />
          <div>
            <CardTitle>Your data</CardTitle>
            <CardDescription>Download everything we store about you, or delete your account. Scans older than 12 months are deleted automatically.</CardDescription>
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        <Button asChild variant="outline" size="sm"><a href="/api/account/export" download><Download /> Export my data (JSON)</a></Button>

        {!confirming ? (
          <div>
            <Button variant="outline" size="sm" className="border-critical/40 text-critical hover:bg-critical/10" onClick={() => setConfirming(true)}>
              <Trash2 /> Delete account
            </Button>
          </div>
        ) : (
          <form onSubmit={onDelete} noValidate className="space-y-3 rounded-lg border border-critical/40 bg-critical/5 p-4">
            <p className="text-sm">
              <span className="font-semibold">This can&apos;t be undone.</span>{" "}
              <span className="text-muted-foreground">Your scans, findings, saved connections and encrypted keys are deleted immediately. To revoke a role, also delete its CloudFormation stack in AWS.</span>
            </p>
            <div className="space-y-1.5">
              <Label htmlFor="delete-password">Enter your password to confirm</Label>
              <Input id="delete-password" name="password" type="password" autoComplete="current-password" className="sm:w-72"
                aria-invalid={!!error} aria-describedby="delete-error" />
              <FieldError id="delete-error">{error}</FieldError>
            </div>
            <div className="flex gap-2">
              <Button size="sm" disabled={busy} className="bg-critical text-white hover:bg-critical/90">{busy && <Loader2 className="animate-spin" />} Delete my account</Button>
              <Button type="button" size="sm" variant="ghost" onClick={() => { setConfirming(false); setError(undefined); }}>Cancel</Button>
            </div>
          </form>
        )}
      </CardContent>
    </Card>
  );
}
