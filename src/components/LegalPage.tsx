import { AlertTriangle } from "lucide-react";
import Link from "next/link";
import { Logo } from "./Logo";
import { ThemeToggle } from "./ThemeToggle";
import { Card } from "./ui/card";

export const ADVISORY_DISCLAIMER =
  "CloudAudit results are advisory only. They are not a security guarantee, audit, certification or proof of compliance, and a clean result does not mean your environment is secure.";

export function LegalFooterLinks({ className }: { className?: string }) {
  return (
    <nav aria-label="Legal" className={className}>
      <Link href="/terms" className="hover:text-foreground hover:underline">Terms</Link>
      <span aria-hidden> · </span>
      <Link href="/privacy" className="hover:text-foreground hover:underline">Privacy</Link>
    </nav>
  );
}

export function LegalSection({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-3">
      <h2 className="text-lg font-semibold tracking-tight">{title}</h2>
      <div className="space-y-3 text-sm leading-relaxed text-muted-foreground [&_li]:ml-5 [&_li]:list-disc [&_strong]:text-foreground">{children}</div>
    </section>
  );
}

export function LegalPage({ title, updated, children }: { title: string; updated: string; children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col">
      <header className="mx-auto flex w-full max-w-3xl items-center justify-between px-4 py-4 sm:px-6">
        <Logo />
        <ThemeToggle />
      </header>
      <main className="mx-auto w-full max-w-3xl flex-1 px-4 pb-16 sm:px-6">
        <p role="note" className="mb-6 flex items-start gap-2 rounded-lg border border-medium/40 bg-medium/10 p-4 text-sm">
          <AlertTriangle className="mt-0.5 size-4 shrink-0 text-medium" />
          <span><strong>Draft – not legal advice.</strong> This document is a draft for review by the university/supervisor before public launch. Text in [square brackets] is a placeholder.</span>
        </p>
        <Card className="space-y-8 p-6 sm:p-10">
          <div>
            <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">{title}</h1>
            <p className="mt-1 text-xs text-muted-foreground">Last updated: {updated}</p>
          </div>
          {children}
        </Card>
      </main>
      <footer className="border-t py-6 text-center text-xs text-muted-foreground">
        <p>CloudAudit · Final Year Project</p>
        <LegalFooterLinks className="mt-1" />
      </footer>
    </div>
  );
}
