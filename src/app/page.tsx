import { redirect } from "next/navigation";
import { auth } from "@/auth";

// The front door: staff to their workspace, platform admins to the panel.
export default async function Home() {
  const s = (await auth()) as { kind?: string } | null;
  redirect(s?.kind === "platform" ? "/platform" : s?.kind === "tenant" ? "/app" : "/login");
}
