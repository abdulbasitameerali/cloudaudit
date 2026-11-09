import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/server/auth";
import { AppShell } from "@/components/AppShell";
import { VerifyEmailBanner } from "@/components/VerifyEmailBanner";

/** Shell for every logged-in page. Middleware checks the cookie signature; this also rejects revoked sessions. */
export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  return (
    <AppShell>
      {!user.emailVerified && <VerifyEmailBanner email={user.email} />}
      {children}
    </AppShell>
  );
}
