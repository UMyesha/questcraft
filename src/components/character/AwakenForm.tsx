"use client";

import { useActionState } from "react";
import { createCharacterAction } from "@/server/actions/character";
import { NO_ERROR, type FormState } from "@/server/actions/types";
import { PLAYER_SPRITES } from "@/server/validation";

/** Sprite choices, all from the admitted Ninja Adventure family. */
const SPRITE_LABELS: Record<(typeof PLAYER_SPRITES)[number], string> = {
  "ninja-green": "Green",
  "ninja-blue": "Blue",
  "ninja-red": "Red",
  "ninja-yellow": "Yellow",
};

export function AwakenForm() {
  const [state, formAction, pending] = useActionState<FormState, FormData>(
    createCharacterAction,
    NO_ERROR,
  );

  return (
    <form
      action={formAction}
      className="w-full max-w-sm border-4 border-ui-border bg-ui-panel p-6 text-ui-text shadow-[6px_6px_0_0_var(--qc-ui-shadow)]"
    >
      <h1 className="font-mono text-xl font-bold uppercase tracking-widest">Awaken</h1>
      <p className="mt-2 font-mono text-xs text-ui-text-muted">
        The Guild records one adventurer per member.
      </p>

      <label className="mt-4 block font-mono text-xs uppercase tracking-wide">
        Name
        <input
          name="name"
          type="text"
          required
          minLength={2}
          maxLength={24}
          className="mt-1 w-full border-2 border-ui-border bg-ui-panel-shade px-2 py-1 font-mono text-sm"
        />
      </label>

      <fieldset className="mt-4">
        <legend className="font-mono text-xs uppercase tracking-wide">Sprite</legend>
        <div className="mt-2 flex gap-2">
          {PLAYER_SPRITES.map((sprite, index) => (
            <label key={sprite} className="flex items-center gap-1 font-mono text-xs">
              <input type="radio" name="spriteKey" value={sprite} defaultChecked={index === 0} required />
              {SPRITE_LABELS[sprite]}
            </label>
          ))}
        </div>
      </fieldset>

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
        {pending ? "…" : "Enter Guild Town"}
      </button>
    </form>
  );
}
