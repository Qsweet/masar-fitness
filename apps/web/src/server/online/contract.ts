import "server-only";
import { signContract, type DomainError, type SignedContract } from "@masar/domain";
import { currentContract } from "../contract/current";

/** ما يخص العقد من نموذج شراء يلا ستارت (القرار 183). */
export interface SubmittedContract {
  readonly signature?: string | undefined;
  readonly contractConsent?: "yes" | undefined;
  readonly contractVersion?: string | undefined;
}

export type ContractReason = "signature" | "contract";
/** سبب الرفض لكل حقل: رمز نصه في `contractAr.errors`. */
export type ContractErrors = Readonly<Partial<Record<ContractReason, string>>>;

export interface ReadContract {
  readonly signed: SignedContract | null;
  readonly errors: ContractErrors;
}

function errorsByField(errors: readonly DomainError[]): ContractErrors {
  const reasonOf = (field: ContractReason) => errors.find((error) => error.field === field)?.reason;
  const [signature, contract] = [reasonOf("signature"), reasonOf("contract")];
  return {
    ...(signature === undefined ? {} : { signature }),
    ...(contract === undefined ? {} : { contract }),
  };
}

/** يحكم على التوقيع مقابل عقد يلا ستارت المنشور الآن. بلا عقد منشور: لا توقيع ولا خطأ. */
export async function readYallaContract(submitted: SubmittedContract): Promise<ReadContract> {
  const document = await currentContract("yalla");
  const signed = signContract(document, {
    signature: submitted.signature,
    consented: submitted.contractConsent === "yes",
    version: submitted.contractVersion,
  });
  return signed.ok
    ? { signed: signed.value, errors: {} }
    : { signed: null, errors: errorsByField(signed.error) };
}
