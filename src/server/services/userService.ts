import { err, ok, type Result } from "@/domain/result";
import { db } from "../db";
import { hashPassword } from "../password";
import { isUniqueViolation } from "../prismaErrors";
import { signUpSchema, type SignUpInput } from "../validation";

/**
 * Sign-up is a deliberate application flow. The Credentials provider only
 * verifies an existing account — it never creates one — so a typo in an email
 * cannot silently mint a user.
 */

export type SignUpError = "E_INVALID_INPUT" | "E_EMAIL_TAKEN";

export interface SignedUpUser {
  readonly id: string;
  readonly email: string;
}

export async function signUpUser(input: SignUpInput): Promise<Result<SignedUpUser, SignUpError>> {
  const parsed = signUpSchema.safeParse(input);
  if (!parsed.success) return err("E_INVALID_INPUT");
  const { email, password, name } = parsed.data;

  const passwordHash = await hashPassword(password);
  try {
    const user = await db.user.create({
      data: { email, name: name ?? null, passwordHash },
      // Note the select: the hash never leaves this function.
      select: { id: true, email: true },
    });
    return ok({ id: user.id, email: user.email as string });
  } catch (error) {
    if (isUniqueViolation(error)) return err("E_EMAIL_TAKEN");
    throw error;
  }
}
