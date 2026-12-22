"use client";

import { useState } from "react";
import { Icon } from "@/components/ui/icon";

const CODE_SLICE = 6;
const COPY_RESET_MS = 2200;

interface MemberReferralCardProps {
  readonly referenceCode: string;
  readonly targetPath: "/online" | "/ar/trial";
  readonly title?: string;
  readonly rewardNote?: string;
}

export function MemberReferralCard({
  referenceCode,
  targetPath,
  title = "ادعُ صديقك واكسب +7 أيام مجانية (تذكرة ضيف)",
  rewardNote = "شارك رابطك الخاص مع صديقك — يحصل على تجربة مخصّصة، ويُضاف لك رصيد مكافآت + 7 أيام إضافية فور اشتراكه.",
}: MemberReferralCardProps) {
  const [copied, setCopied] = useState(false);
  const cleanRef =
    referenceCode
      .replace(/[^A-Za-z0-9]/g, "")
      .slice(-CODE_SLICE)
      .toUpperCase() || "VIP27";
  const sharePath = `${targetPath}?ref=${cleanRef}`;

  const handleCopy = () => {
    const fullUrl =
      typeof window !== "undefined" ? `${window.location.origin}${sharePath}` : sharePath;
    void navigator.clipboard.writeText(fullUrl).then(() => {
      setCopied(true);
      window.setTimeout(() => {
        setCopied(false);
      }, COPY_RESET_MS);
    });
  };

  const whatsappText = encodeURIComponent(
    `جرّب معي يلا ستارت / مسار الأبطال! استخدم رابط الدعوة الخاص فيني (${cleanRef}): https://srv2195572.hstgr.cloud${sharePath}`,
  );

  return (
    <section className="mo-card" aria-label={title}>
      <h2>{title}</h2>
      <p className="mo-meta">{rewardNote}</p>
      <div className="mo-receipt-row">
        <div>
          <span>كود الدعوة الخاص بك</span>
          <strong dir="ltr">{cleanRef}</strong>
        </div>
        <div>
          <span>المكافأة</span>
          <strong>+7 أيام / رصيد محفظة</strong>
        </div>
      </div>
      <div className="mo-actions">
        <button type="button" className="mo-primary" onClick={handleCopy}>
          <Icon name="spark" />
          <span>{copied ? "تم نسخ رابط الدعوة ✓" : "نسخ رابط الدعوة"}</span>
        </button>
        <a
          className="mo-secondary"
          href={`https://wa.me/?text=${whatsappText}`}
          target="_blank"
          rel="noreferrer"
        >
          مشاركة عبر واتساب ←
        </a>
      </div>
    </section>
  );
}
