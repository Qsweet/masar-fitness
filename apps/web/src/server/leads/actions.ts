"use server";

import { requestIp } from "../checkout/throttle";
import { visitorAttribution } from "../tracking/visitor-attribution";
import { captureContactLead, captureTrialLead, type TrialPassResult } from "./capture";

/**
 * إجراءا نموذجي الزائر (القرار 162). عامّان بلا هوية؛ حمايتهما التحقق من الشكل وحد المحاولات داخل
 * `captureTrialLead` و`captureContactLead` (يستدعيان `reserveLeadAddress` قبل أي قراءة أو كتابة).
 */
export async function requestTrialPassAction(input: unknown): Promise<TrialPassResult> {
  return captureTrialLead(input, await requestIp(), await visitorAttribution());
}

/** لا يرجع شيئًا: نجاح الحفظ أو فشله لا يغيّر ما يراه الزائر. */
export async function saveContactLeadAction(input: unknown): Promise<void> {
  await captureContactLead(input, await requestIp(), await visitorAttribution());
}
