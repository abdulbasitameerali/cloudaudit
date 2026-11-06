import { redirect } from "next/navigation";
import { getUserId } from "@/lib/server/auth";

export default async function Home() {
  redirect((await getUserId()) ? "/scans" : "/login");
}
