"use client";
import { Loader2, LogOut } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "./ui/button";
import { Card, CardHeader, CardDescription, CardTitle } from "./ui/card";

export function SessionsCard() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  async function logoutAll() {
    if (!confirm("Sign out on every device, including this one?")) return;
    setBusy(true);
    const res = await fetch("/api/auth/logout-all", { method: "POST" }).catch(() => null);
    setBusy(false);
    if (!res?.ok) return toast.error("Could not sign out other devices");
    toast.success("Signed out everywhere");
    router.push("/login");
    router.refresh();
  }

  return (
    <Card>
      <CardHeader className="flex-row items-center justify-between gap-4">
        <div className="flex gap-3">
          <LogOut className="size-5 text-primary" />
          <div>
            <CardTitle>Sessions</CardTitle>
            <CardDescription>Lost a device or shared a computer? Sign out everywhere. Resetting your password does this too.</CardDescription>
          </div>
        </div>
        <Button variant="outline" size="sm" disabled={busy} onClick={logoutAll}>{busy && <Loader2 className="animate-spin" />} Sign out everywhere</Button>
      </CardHeader>
    </Card>
  );
}
