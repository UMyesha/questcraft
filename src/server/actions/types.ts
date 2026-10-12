/** Shared shape for `useActionState` forms. Kept out of "use server" files, which may only export async functions. */
export interface FormState {
  readonly error: string | null;
}

export const NO_ERROR: FormState = { error: null };
