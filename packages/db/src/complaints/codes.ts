import {
  COMPLAINT_CATEGORIES,
  COMPLAINT_PRIORITIES,
  COMPLAINT_STATUSES,
  DomainError,
  type ComplaintCategory,
  type ComplaintPriority,
  type ComplaintStatus,
} from "@masar/domain";

/** الرموز محفوظة نصًا بقيد في القاعدة؛ قيمة خارج القائمة خلل يُرمى ولا يُعرض. */
function known<T extends string>(codes: readonly T[], value: string): T {
  const code = codes.find((candidate) => candidate === value);
  if (code === undefined) {
    throw new DomainError("invariant", "complaint.unknown_code");
  }
  return code;
}

export const asStatus = (value: string): ComplaintStatus => known(COMPLAINT_STATUSES, value);
export const asCategory = (value: string): ComplaintCategory => known(COMPLAINT_CATEGORIES, value);
export const asPriority = (value: string): ComplaintPriority => known(COMPLAINT_PRIORITIES, value);
