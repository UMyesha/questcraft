"use server";

import { AuthError } from "next-auth";
import { redirect } from "next/navigation";
import { signIn } from "../auth";
import { signUpUser } from "../services/userService";
import { credentialsSchema, signUpSchema } from "../validation";
import type { FormState } from "./types";

/**
 * Credentials sign-in and sign-up.
 *
 * Failures are deliberately vague ("not recognised") so the form cannot be used
 * to discover which emails exist. No password or hash is ever logged or
 * returned.
 */

export async function signInAction(_previous: FormState, formData: FormData): Promise<FormState> {
  const parsed = credentialsSchema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
  });
  if (!parsed.success) return { error: "Enter a valid email and password." };

  try {
    await signIn("credentials", { ...parsed.data, redirect: false });
  } catch (error) {
    if (error instanceof AuthError) return { error: "Those credentials were not recognised." };
    throw error;
  }
  // Outside the try: redirect() signals by throwing.
  redirect("/play");
}

export async function signUpAction(_previous: FormState, formData: FormData): Promise<FormState> {
  const parsed = signUpSchema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
    name: formData.get("name") || undefined,
  });
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return { error: issue?.message ?? "Enter a valid email and password." };
  }

  const created = await signUpUser(parsed.data);
  if (!created.ok) {
    return {
      error:
        created.error === "E_EMAIL_TAKEN"
          ? "An account with that email already exists."
          : "Enter a valid email and password.",
    };
  }

  try {
    await signIn("credentials", { ...parsed.data, redirect: false });
  } catch (error) {
    if (error instanceof AuthError) return { error: "Account created — please sign in." };
    throw error;
  }
  redirect("/awaken");
}
