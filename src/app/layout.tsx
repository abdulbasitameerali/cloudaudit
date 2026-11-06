import type { Metadata } from "next";
import Link from "next/link";
import { getUserId } from "@/lib/server/auth";
import { LogoutButton } from "@/components/LogoutButton";
import "./globals.css";

export const metadata: Metadata = { title: "CloudAudit", description: "Zero-cost cloud misconfiguration scanner" };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const userId = await getUserId();
  return (
    <html lang="en">
      <body className="min-h-screen bg-slate-50 text-slate-900 antialiased">
        <header className="border-b bg-white">
          <nav className="mx-auto flex max-w-5xl items-center gap-6 px-4 py-3">
            <Link href="/" className="font-semibold text-indigo-700">CloudAudit</Link>
            {userId ? (
              <>
                <Link href="/scans" className="text-sm hover:underline">Scan history</Link>
                <Link href="/scans/new" className="text-sm hover:underline">New scan</Link>
                <span className="ml-auto"><LogoutButton /></span>
              </>
            ) : (
              <span className="ml-auto flex gap-4 text-sm">
                <Link href="/login" className="hover:underline">Log in</Link>
                <Link href="/signup" className="hover:underline">Sign up</Link>
              </span>
            )}
          </nav>
        </header>
        <main className="mx-auto max-w-5xl px-4 py-8">{children}</main>
      </body>
    </html>
  );
}
