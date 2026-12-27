"use server";

import { requestIp } from "../checkout/throttle";
import { requireComplaints } from "./flag";
import type { ComplaintFormState, TrackFormState } from "./form-state";
import { receiveComplaint, trackComplaint } from "./receive";

/** إجراءا صفحتي الشكاوى (القرار 185). عامّان بلا هوية؛ التحقق وحد المحاولات داخل الدالتين. */
export async function submitComplaintAction(
  _previous: ComplaintFormState,
  formData: FormData,
): Promise<ComplaintFormState> {
  requireComplaints();
  return receiveComplaint(formData, await requestIp());
}

/** النتيجة في جواب الطلب نفسه: لا الرقم المرجعي ولا الجوال يدخلان عنوان الصفحة. */
export async function trackComplaintAction(
  _previous: TrackFormState,
  formData: FormData,
): Promise<TrackFormState> {
  requireComplaints();
  return trackComplaint(formData, await requestIp());
}
