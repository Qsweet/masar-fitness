import { TRIAL_CONFIRMATIONS, trialNotices, type TrialNotice } from "@/i18n/dictionaries/trial-ar";

function isTrialNotice(value: unknown): value is TrialNotice {
  return typeof value === "string" && Object.hasOwn(trialNotices, value);
}

export function TrialNoticeLine({ value }: { readonly value: unknown }) {
  if (!isTrialNotice(value)) return null;
  return (
    <p className="mo-notice" role={TRIAL_CONFIRMATIONS.has(value) ? "status" : "alert"}>
      {trialNotices[value]}
    </p>
  );
}
