/** Shared shape for `useActionState` forms. Kept out of "use server" files, which may only export async functions. */
export interface FormState {
  readonly error: string | null;
}

export const NO_ERROR: FormState = { error: null };

/**
 * What a mutation returns to the client.
 *
 * The error carries a stable `code` for the UI to branch on and a sentence for
 * the player to read, rather than a Prisma error or a stack trace. Nothing in
 * here ever leaks a database detail.
 */
export type ActionResult<T> =
  | { readonly ok: true; readonly data: T }
  | { readonly ok: false; readonly code: string; readonly error: string };
