"use server";

import { AuthError } from "next-auth";
import { signIn } from "@/auth";
import type { FormState } from "@/components/ui";

export async function tenantLogin(_prev: FormState | undefined, fd: FormData): Promise<FormState> {
  try {
    await signIn("tenant", { workspace: fd.get("workspace"), email: fd.get("email"), password: fd.get("password"), redirectTo: "/app" });
    return {};
  } catch (e) {
    if (e instanceof AuthError) return { error: "Workspace, email or password is not right." };
    throw e;
  }
}
