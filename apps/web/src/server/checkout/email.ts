import "server-only";
import { DomainError, err, ok, type Result } from "@masar/domain";
import { z } from "zod";
import { MAX_EMAIL_INPUT_LENGTH } from "@/config/checkout";

const emailSchema = z.email().max(MAX_EMAIL_INPUT_LENGTH);

function emailError(reason: string): DomainError {
  return new DomainError("validation", reason, { field: "email" });
}

/** بريد مشتري النادي (القرار 141): إلزامي، بفحص يلا ستارت نفسه وتوحيده إلى حروف صغيرة. */
export function parseCustomerEmail(input: string): Result<string, DomainError> {
  const email = input.trim().toLowerCase();
  if (email === "") {
    return err(emailError("buyer.email_required"));
  }
  return emailSchema.safeParse(email).success ? ok(email) : err(emailError("buyer.email_invalid"));
}
