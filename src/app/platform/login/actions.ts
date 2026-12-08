"use server";

import { AuthError } from "next-auth";
import { signIn } from "@/auth";
import type { FormState } from "@/components/ui";

export async function platformLogin(_prev: FormState | undefined, fd: FormData): Promise<FormState> {
  try {
    await signIn("platform", { email: fd.get("email"), password: fd.get("password"), redirectTo: "/platform" });
    return {};
  } catch (e) {
    if (e instanceof AuthError) return { error: "Email or password is not right." };
    throw e;
  }
}
