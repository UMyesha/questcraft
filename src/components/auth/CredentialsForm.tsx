"use client";

import Link from "next/link";
import { useActionState } from "react";
import { signInAction, signUpAction } from "@/server/actions/auth";
import { NO_ERROR, type FormState } from "@/server/actions/types";

/**
 * Auth is a form-heavy administrative screen, so it uses a cleaner web layout —
 * but still on QuestCraft's palette and panel, so it belongs to the game.
 */
export function CredentialsForm({ mode }: { mode: "signin" | "signup" }) {
  const isSignUp = mode === "signup";
  const [state, formAction, pending] = useActionState<FormState, FormData>(
    isSignUp ? signUpAction : signInAction,
    NO_ERROR,
  );

  return (
    <form
      action={formAction}
      className="w-full max-w-sm border-4 border-ui-border bg-ui-panel p-6 text-ui-text shadow-[6px_6px_0_0_var(--qc-ui-shadow)]"
    >
      <h1 className="font-mono text-xl font-bold uppercase tracking-widest">
        {isSignUp ? "Join the Guild" : "Enter the Guild"}
      </h1>

      {isSignUp && (
        <label className="mt-4 block font-mono text-xs uppercase tracking-wide">
          Name (optional)
          <input
            name="name"
            type="text"
            autoComplete="nickname"
            maxLength={40}
            className="mt-1 w-full border-2 border-ui-border bg-ui-panel-shade px-2 py-1 font-mono text-sm"
          />
        </label>
      )}

      <label className="mt-4 block font-mono text-xs uppercase tracking-wide">
        Email
        <input
          name="email"
          type="email"
          required
          autoComplete="email"
          className="mt-1 w-full border-2 border-ui-border bg-ui-panel-shade px-2 py-1 font-mono text-sm"
        />
      </label>

      <label className="mt-4 block font-mono text-xs uppercase tracking-wide">
        Password
        <input
          name="password"
          type="password"
          required
          minLength={10}
          maxLength={72}
          autoComplete={isSignUp ? "new-password" : "current-password"}
          className="mt-1 w-full border-2 border-ui-border bg-ui-panel-shade px-2 py-1 font-mono text-sm"
        />
      </label>

      {state.error && (
        <p role="alert" className="mt-4 border-2 border-state-danger px-2 py-1 font-mono text-xs">
          {state.error}
        </p>
      )}

      <button
        type="submit"
        disabled={pending}
        className="mt-6 w-full border-2 border-ui-border bg-accent-gold px-3 py-2 font-mono text-sm font-bold uppercase tracking-widest disabled:opacity-60"
      >
        {pending ? "…" : isSignUp ? "Create account" : "Sign in"}
      </button>

      <p className="mt-4 font-mono text-xs text-ui-text-muted">
        {isSignUp ? "Already a member? " : "No account yet? "}
        <Link href={isSignUp ? "/login" : "/signup"} className="underline">
          {isSignUp ? "Sign in" : "Join the Guild"}
        </Link>
      </p>
    </form>
  );
}
