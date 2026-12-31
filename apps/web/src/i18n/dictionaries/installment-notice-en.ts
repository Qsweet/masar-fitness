import type { installmentNoticeAr } from "./installment-notice-ar";
import type { Widen } from "./widen";

/** English instalment notices. Follows the Arabic reference shape. */
export const installmentNoticeEn: Widen<typeof installmentNoticeAr> = {
  due: "Hi {name}, instalment {n} of {count} for your MastersWay membership is due: {amount} SAR.\nTime to pay, in days from today: {days}.\nPay here:\n{link}",
  grace_ending:
    "Hi {name}, today is the last day to pay instalment {n} of {count}: {amount} SAR.\nAfter today your membership is paused until you pay.\nPay here:\n{link}",
  suspended:
    "Hi {name}, your membership is paused because instalment {n} was not paid: {amount} SAR.\nIt resumes as soon as you pay. Days left before the membership ends for good: {days}.\nPay here:\n{link}",
  defaulted:
    "{name}, your MastersWay membership has ended because instalment {n} was not paid in time.\nFor questions, contact the club.\nYour order:\n{link}",
  paid: "Hi {name}, we received instalment {n} of {count}: {amount} SAR ✅\nYour instalments:\n{link}",
};
