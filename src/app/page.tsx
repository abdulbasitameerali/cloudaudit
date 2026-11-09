import { ArrowRight, Cloud, Database, FileCode2, Gauge, Globe, KeyRound, Lock, ShieldAlert, Terminal } from "lucide-react";
import Link from "next/link";
import { getUserId } from "@/lib/server/auth";
import { LegalFooterLinks } from "@/components/LegalPage";
import { Logo } from "@/components/Logo";
import { ThemeToggle } from "@/components/ThemeToggle";
import { SeverityBadge, type SeverityName } from "@/components/SeverityBadge";
import { Button } from "@/components/ui/button";
import { ScoreGauge } from "@/components/ScoreGauge";

const RISKS = [
  { icon: Globe, title: "Public storage buckets", text: "One ACL set to public-read exposes every object to the internet." },
  { icon: Terminal, title: "SSH open to 0.0.0.0/0", text: "Port 22 open to the world gets brute-forced within minutes." },
  { icon: Database, title: "Unencrypted databases", text: "Plain-text storage turns a stolen snapshot into a data breach." },
];

const FEATURES = [
  { icon: FileCode2, title: "Config file scanning", text: "Upload Terraform, a GCP Cloud Asset Inventory export or an Azure ARM template. Parsed in memory, never stored." },
  { icon: KeyRound, title: "Live AWS scanning", text: "Connect read-only keys. Only List, Get and Describe APIs are called. Keys are encrypted with AES-256-GCM." },
  { icon: Gauge, title: "Security score and fixes", text: "Every scan gets a 0–100 score, findings ranked by severity and a concrete remediation step for each one." },
];

const PREVIEW: { sev: SeverityName; title: string; res: string }[] = [
  { sev: "critical", title: "Storage bucket publicly accessible", res: "aws_s3_bucket.assets" },
  { sev: "critical", title: "IAM policy grants *:*", res: "aws_iam_policy.admin" },
  { sev: "high", title: "SSH open to 0.0.0.0/0", res: "aws_security_group.web" },
  { sev: "medium", title: "EBS volume not encrypted", res: "aws_ebs_volume.data" },
  { sev: "low", title: "Bucket versioning disabled", res: "aws_s3_bucket.logs" },
];

export default async function Landing() {
  const loggedIn = !!(await getUserId());

  return (
    <div className="relative overflow-hidden">
      <div aria-hidden className="pointer-events-none absolute inset-x-0 -top-40 h-[480px] bg-[radial-gradient(ellipse_at_center,var(--primary)_0%,transparent_65%)] opacity-20" />

      <header className="relative mx-auto flex max-w-6xl items-center justify-between px-4 py-4 sm:px-6">
        <Logo />
        <nav className="flex items-center gap-1 sm:gap-2">
          <ThemeToggle />
          {loggedIn ? (
            <Button asChild><Link href="/dashboard">Open dashboard</Link></Button>
          ) : (
            <>
              <Button asChild variant="ghost" className="hidden sm:inline-flex"><Link href="/login">Log in</Link></Button>
              <Button asChild><Link href="/signup">Get started</Link></Button>
            </>
          )}
        </nav>
      </header>

      <main className="relative">
        <section className="mx-auto max-w-6xl px-4 pt-12 pb-16 text-center sm:px-6 sm:pt-20">
          <span className="inline-flex items-center gap-2 rounded-full border bg-card/60 px-3 py-1 text-xs text-muted-foreground">
            <ShieldAlert className="size-3.5 text-primary" /> 10 rules across AWS, GCP and Azure
          </span>
          <h1 className="mx-auto mt-6 max-w-3xl text-4xl font-bold tracking-tight sm:text-6xl">
            Find cloud misconfigurations <span className="text-primary">before attackers do</span>
          </h1>
          <p className="mx-auto mt-5 max-w-2xl text-base text-muted-foreground sm:text-lg">
            Most cloud breaches are not clever exploits. They are a public bucket, an open SSH port or an unencrypted database.
            CloudAudit finds them in seconds and tells you exactly how to fix them.
          </p>
          <div className="mt-8 flex flex-col justify-center gap-3 sm:flex-row">
            <Button asChild size="lg"><Link href={loggedIn ? "/scans/new" : "/signup"}>Start a free scan <ArrowRight /></Link></Button>
            {!loggedIn && <Button asChild size="lg" variant="outline"><Link href="/login">Log in</Link></Button>}
          </div>

          <div className="mx-auto mt-12 grid max-w-4xl gap-3 text-left sm:grid-cols-3">
            {RISKS.map(({ icon: Icon, title, text }) => (
              <div key={title} className="flex gap-3 rounded-xl border border-critical/25 bg-critical/5 p-4">
                <Icon className="mt-0.5 size-5 shrink-0 text-critical" />
                <div>
                  <p className="text-sm font-semibold">{title}</p>
                  <p className="mt-1 text-xs text-muted-foreground">{text}</p>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Product preview */}
        <section className="mx-auto max-w-5xl px-4 sm:px-6">
          <div className="rounded-2xl border bg-card p-2 shadow-2xl shadow-primary/10">
            <div className="flex items-center gap-1.5 border-b px-3 pb-2">
              <span className="size-2.5 rounded-full bg-critical/70" /><span className="size-2.5 rounded-full bg-medium/70" /><span className="size-2.5 rounded-full bg-good/70" />
              <span className="ml-3 truncate text-xs text-muted-foreground">cloudaudit / scans / aws-misconfigured.tf</span>
            </div>
            <div className="grid gap-4 p-4 md:grid-cols-[220px_1fr]">
              <div className="flex flex-col items-center justify-center rounded-xl border bg-background p-6">
                <ScoreGauge score={12} size={140} />
                <p className="mt-3 text-xs text-muted-foreground">Security score</p>
              </div>
              <div className="overflow-hidden rounded-xl border bg-background">
                {PREVIEW.map((f) => (
                  <div key={f.title} className="flex items-center gap-3 border-b px-4 py-3 last:border-0">
                    <SeverityBadge severity={f.sev} className="w-20 justify-center" />
                    <span className="flex-1 truncate text-sm font-medium">{f.title}</span>
                    <code className="hidden truncate text-xs text-muted-foreground sm:block">{f.res}</code>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>

        <section className="mx-auto max-w-6xl px-4 py-20 sm:px-6">
          <h2 className="text-center text-2xl font-semibold tracking-tight sm:text-3xl">Everything you need to audit a cloud account</h2>
          <div className="mt-10 grid gap-4 md:grid-cols-3">
            {FEATURES.map(({ icon: Icon, title, text }) => (
              <div key={title} className="rounded-xl border bg-card p-6 transition-colors hover:border-primary/50">
                <span className="grid size-10 place-items-center rounded-lg bg-primary/15 text-primary"><Icon className="size-5" /></span>
                <h3 className="mt-4 font-semibold">{title}</h3>
                <p className="mt-2 text-sm text-muted-foreground">{text}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="mx-auto max-w-6xl px-4 pb-20 sm:px-6">
          <div className="flex flex-col items-center gap-4 rounded-2xl border bg-gradient-to-br from-primary/15 to-transparent p-10 text-center">
            <div className="flex gap-3 text-muted-foreground"><Cloud /><Lock /><ShieldAlert /></div>
            <h2 className="text-2xl font-semibold tracking-tight">Run your first scan in under a minute</h2>
            <p className="max-w-lg text-sm text-muted-foreground">Free, read-only and no agent to install. Try it with one of the bundled sample configs.</p>
            <Button asChild size="lg"><Link href={loggedIn ? "/scans/new" : "/signup"}>Create free account <ArrowRight /></Link></Button>
          </div>
        </section>
      </main>

      <footer className="border-t py-6 text-center text-xs text-muted-foreground">
        <p>CloudAudit · Final Year Project</p>
        <LegalFooterLinks className="mt-1" />
      </footer>
    </div>
  );
}
