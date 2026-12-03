"use client";

import { useState, useTransition } from "react";
import {
  revealAbandonedWhatsAppAction,
  sendAbandonedReminderAction,
} from "@/server/admin/actions/abandoned";
import styles from "@/app/admin/(panel)/partners/partner-admin.module.css";

export function AbandonedOrderActions({
  orderId,
  reminded,
}: {
  readonly orderId: string;
  readonly reminded: boolean;
}) {
  const [status, setStatus] = useState<string | null>(null);
  const [isReminded, setIsReminded] = useState(reminded);
  const [pending, startTransition] = useTransition();

  function handleAutoRemind() {
    setStatus(null);
    startTransition(async () => {
      const res = await sendAbandonedReminderAction(orderId);
      setStatus(res.message);
      if (res.ok) {
        setIsReminded(true);
      }
    });
  }

  function handleWhatsApp() {
    setStatus(null);
    startTransition(async () => {
      const res = await revealAbandonedWhatsAppAction(orderId);
      setStatus(res.message);
      if (res.ok && res.whatsappUrl !== null) {
        window.open(res.whatsappUrl, "_blank", "noopener,noreferrer");
      }
    });
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "0.35rem" }}>
      <div style={{ display: "flex", gap: "0.4rem", flexWrap: "wrap" }}>
        <button
          type="button"
          disabled={pending}
          className={styles.btnGhost}
          onClick={handleAutoRemind}
        >
          {isReminded ? "إعادة التذكير" : "إرسال تذكير آلي"}
        </button>
        <button
          type="button"
          disabled={pending}
          className={styles.btnGold}
          onClick={handleWhatsApp}
        >
          متابعة واتساب
        </button>
      </div>
      {status === null ? null : (
        <span style={{ fontSize: "0.78rem", color: "var(--a-muted)" }}>{status}</span>
      )}
    </div>
  );
}
