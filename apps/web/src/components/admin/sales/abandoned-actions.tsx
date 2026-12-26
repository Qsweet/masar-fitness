"use client";

import { useState, useTransition } from "react";
import { REMINDER_COOLDOWN_HOURS } from "@/config/admin-abandoned";
import type { AdminDictionary } from "@/i18n/admin";
import { fill } from "@/i18n/fill";
import { formatNumber } from "@/i18n/format";
import {
  revealAbandonedWhatsAppAction,
  sendAbandonedReminderAction,
  type AbandonedOutcome,
} from "@/server/admin/actions/abandoned";
import { buttonClass } from "../ui/kit";
import styles from "./abandoned.module.css";

interface AbandonedActionsProps {
  readonly orderId: string;
  readonly reference: string;
  readonly followedUp: boolean;
  readonly text: AdminDictionary["sales"]["abandoned"];
}

/**
 * متابعة طلب متروك: تذكير آلي من بوابة الرسائل، أو فتح واتساب برسالة جاهزة (يكشف الرقم ويُسجَّل).
 * النتيجة تُعلَن تحت الزرين في منطقة حية.
 */
export function AbandonedActions({ orderId, reference, followedUp, text }: AbandonedActionsProps) {
  const [outcome, setOutcome] = useState<AbandonedOutcome | null>(null);
  const [pending, startTransition] = useTransition();

  function remind(): void {
    startTransition(async () => {
      setOutcome((await sendAbandonedReminderAction(orderId)).outcome);
    });
  }

  function openWhatsApp(): void {
    startTransition(async () => {
      const result = await revealAbandonedWhatsAppAction(orderId);
      setOutcome(result.outcome);
      if (result.whatsappUrl !== null) {
        window.open(result.whatsappUrl, "_blank", "noopener,noreferrer");
      }
    });
  }

  return (
    <div className={styles.actions}>
      <div className={styles.buttons}>
        <button
          type="button"
          disabled={pending}
          aria-label={fill(text.remindLabel, { reference })}
          className={buttonClass({ variant: "secondary", size: "small" })}
          onClick={remind}
        >
          {followedUp ? text.remindAgain : text.remind}
        </button>
        <button
          type="button"
          disabled={pending}
          aria-label={fill(text.whatsappLabel, { reference })}
          className={buttonClass({ variant: "secondary", size: "small" })}
          onClick={openWhatsApp}
        >
          {text.whatsapp}
        </button>
      </div>
      <p className={styles.outcome} role="status">
        {outcome === null
          ? null
          : fill(text.outcomes[outcome], { hours: formatNumber(REMINDER_COOLDOWN_HOURS) })}
      </p>
    </div>
  );
}
