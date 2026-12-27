"use client";

import type { FitnessCheckLead, TrialGoal, TrialSlot } from "@masar/domain";
import { useRef, useState } from "react";
import { newEventId, track } from "@/components/tracking/track";
import type { Locale } from "@/i18n/locales";
import { requestTrialPassAction } from "@/server/leads/actions";
import type { SavedPass } from "./trial-outcome";

export interface PassLead {
  readonly name: string;
  readonly mobile: string;
  readonly goal: TrialGoal;
  readonly slot: TrialSlot;
  readonly locale: Locale;
  /** إجابات «اختبر لياقتك» المحفوظة (القرار 195)؛ غائبة من نموذج الزيارة. */
  readonly check?: FitnessCheckLead;
}

/** ما يعرضه النموذج بعد الإرسال. `mobile`: الخادم رفض الجوال، فخطأ بجانب الحقل. */
export type ShownPass = SavedPass | { readonly status: "expired" | "unsaved" };
export type PassOutcome = ShownPass | { readonly status: "mobile" };

export function isShownPass(outcome: PassOutcome | null): outcome is ShownPass {
  return outcome !== null && outcome.status !== "mobile";
}

/**
 * يطلب التذكرة من الخادم، وهو يتحقق ويحفظ قبل أن يرجع رمزًا (القرار 162). ما لم يُحفظ (رفض، عطل، انقطاع)
 * لا رمز له: الاستقبال لا يجد ما لم يُكتب، فالزائر يكمل عبر واتساب.
 */
async function requestPass(lead: PassLead): Promise<PassOutcome> {
  try {
    const result = await requestTrialPassAction(lead);
    if (result.ok) {
      return result;
    }
    return { status: result.reason === "mobile" ? "mobile" : "unsaved" };
  } catch {
    return { status: "unsaved" };
  }
}

/** حال الطلب: إرسال ثانٍ أثناء الأول لا يصل الخادم (المرجع يسبق إعادة الرسم التي تعطّل الزر). */
export function usePassRequest() {
  const [outcome, setOutcome] = useState<PassOutcome | null>(null);
  const [pending, setPending] = useState(false);
  const submitting = useRef(false);
  const submit = async (lead: PassLead) => {
    if (submitting.current) {
      return;
    }
    submitting.current = true;
    setPending(true);
    setOutcome(null);
    const result = await requestPass(lead);
    // تذكرة جديدة وحدها: إعادة عرض تذكرة قائمة ليست طلبًا ثانيًا. لا شيء مما كُتب يُرسل
    if (result.status === "issued") {
      track("generate_lead", {
        eventId: newEventId(),
        ...(lead.check === undefined ? {} : { interest: "fitnessCheck" }),
      });
    }
    setOutcome(result);
    submitting.current = false;
    setPending(false);
  };
  return { outcome, pending, submit };
}
