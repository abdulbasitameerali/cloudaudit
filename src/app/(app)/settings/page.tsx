import { Palette, ShieldCheck } from "lucide-react";
import { ConnectionsCard } from "@/components/ConnectionsCard";
import { SessionsCard } from "@/components/SessionsCard";
import { DataCard } from "@/components/DataCard";
import { ThemeToggle } from "@/components/ThemeToggle";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/misc";

export default function Settings() {
  return (
    <div className="max-w-3xl space-y-6">
      <PageHeader title="Settings" description="Preferences and security information." />
      <Card>
        <CardHeader className="flex-row items-center justify-between">
          <div className="flex gap-3"><Palette className="size-5 text-primary" /><div><CardTitle>Appearance</CardTitle><CardDescription>Switch between dark and light mode.</CardDescription></div></div>
          <ThemeToggle />
        </CardHeader>
      </Card>
      <ConnectionsCard />
      <SessionsCard />
      <DataCard />
      <Card>
        <CardHeader><div className="flex gap-3"><ShieldCheck className="size-5 text-primary" /><div><CardTitle>Scoring</CardTitle><CardDescription>How the security score is calculated.</CardDescription></div></div></CardHeader>
        <CardContent className="text-sm text-muted-foreground">
          Score = max(0, 100 − Σ weight). Weights: critical 25, high 15, medium 8, low 3.
        </CardContent>
      </Card>
    </div>
  );
}
