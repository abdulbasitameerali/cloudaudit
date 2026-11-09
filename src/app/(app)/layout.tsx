import { redirect } from "next/navigation";
import { getUserId } from "@/lib/server/auth";
import { AppShell } from "@/components/AppShell";

/** Shell for every logged-in page. /scans/* is also guarded by middleware; this covers /dashboard and /settings. */
export default async function AppLayout({ children }: { children: React.ReactNode }) {
  if (!(await getUserId())) redirect("/login");
  return <AppShell>{children}</AppShell>;
}
