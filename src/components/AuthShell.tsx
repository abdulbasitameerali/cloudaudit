import { Logo } from "./Logo";
import { ThemeToggle } from "./ThemeToggle";
import { Card } from "./ui/card";

/** Centered card layout for the signed-out email-link pages (verify email, forgot/reset password). */
export function AuthShell({ title, description, children }: { title: string; description?: string; children: React.ReactNode }) {
  return (
    <div className="relative flex min-h-screen flex-col">
      <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-80 bg-[radial-gradient(ellipse_at_top,var(--primary)_0%,transparent_70%)] opacity-15" />
      <header className="relative flex items-center justify-between p-4 sm:px-6">
        <Logo />
        <ThemeToggle />
      </header>
      <main className="relative flex flex-1 items-center justify-center px-4 pb-16">
        <Card className="w-full max-w-sm p-6 sm:p-8">
          <h1 className="text-xl font-semibold tracking-tight">{title}</h1>
          {description && <p className="mt-1 text-sm text-muted-foreground">{description}</p>}
          <div className="mt-6">{children}</div>
        </Card>
      </main>
    </div>
  );
}
