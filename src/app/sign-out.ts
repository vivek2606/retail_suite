"use server";

import { signOut } from "@/auth";

export async function signOutAction(to: string) {
  await signOut({ redirectTo: to === "/platform/login" ? "/platform/login" : "/login" });
}
