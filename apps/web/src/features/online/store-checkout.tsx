import { randomUUID } from "node:crypto";
import { online as t } from "@/i18n/dictionaries/online-ar";
import type { OnlinePresetQuery } from "@/server/online/gender";
import { buyOnline } from "@/server/online/purchase-actions";
import { CheckoutSubmitButton } from "./checkout-submit";
import { getGoalsForGender } from "./yalla-start-lab-sim";

const AGE_LABELS = { "18_30": "18–30 سنة", "31_45": "31–45 سنة", "46_plus": "+46 سنة" } as const;
const ACT_LABELS = { desk: "عمل مكتبي", moderate: "حركة متوسطة", active: "عمل نشط" } as const;
const STAGE_LABELS = {
  standard: "",
  pregnant: "وضع الحمل الآمن",
  postpartum_nursing: "بعد الولادة / مرضعة",
} as const;

export function PresetRecap({ preset }: { readonly preset: OnlinePresetQuery }) {
  const goalLabel = getGoalsForGender(preset.gender)[preset.goalId].label;
  const stageLabel = preset.gender === "female" ? STAGE_LABELS[preset.femaleStage] : "";
  const items = [
    preset.gender === "female" ? "مخصّص للنساء" : "مخصّص للرجال",
    `الهدف: ${goalLabel}`,
    preset.weightKg ? `الوزن: ${String(preset.weightKg)} كجم` : null,
    preset.days ? `${String(preset.days)} أيام/أسبوع` : null,
    AGE_LABELS[preset.ageBracket],
    ACT_LABELS[preset.dailyActivity],
    stageLabel || null,
  ].filter((x): x is string => x !== null);

  return (
    <ul className="mo-pills" aria-label="ملخص خطتك المخصّصة">
      {items.map((item) => (
        <li key={item}>{item}</li>
      ))}
    </ul>
  );
}

function BuyerFields() {
  return (
    <>
      <label>
        {t.name}
        <input name="name" autoComplete="name" maxLength={120} required />
      </label>
      <label>
        {t.email}
        <input name="email" type="email" autoComplete="email" maxLength={254} required />
      </label>
      <label>
        {t.mobile}
        <input name="mobile" type="tel" autoComplete="tel" maxLength={32} required />
      </label>
      <details className="mo-terms">
        <summary>هل لديك كود خصم؟</summary>
        <label>
          أدخل كود الخصم
          <input name="coupon" autoComplete="off" maxLength={32} placeholder="مثال: VIP" dir="ltr" />
        </label>
      </details>
      <label className="mo-tick">
        <input type="checkbox" name="adult" value="yes" required />
        {t.age}
      </label>
      <label className="mo-tick">
        <input type="checkbox" name="agreement" value="yes" required />
        {t.terms}
      </label>
    </>
  );
}

export function OfferCheckoutForm({
  slug,
  versionId,
  termsVersion,
  amountMinor,
  preview,
  preset,
}: {
  readonly slug: string;
  readonly versionId: string;
  readonly termsVersion: string;
  readonly amountMinor: number;
  readonly preview: boolean;
  readonly preset: OnlinePresetQuery;
}) {
  return (
    <form className="mo-form" action={buyOnline}>
      <input type="hidden" name="slug" value={slug} />
      <input type="hidden" name="version" value={versionId} />
      <input type="hidden" name="terms" value={termsVersion} />
      <input type="hidden" name="idem" value={randomUUID()} />
      <input type="hidden" name="amount" value={amountMinor} />
      <input type="hidden" name="gender" value={preset.gender} />
      <input type="hidden" name="age" value={preset.ageBracket} />
      <input type="hidden" name="activity" value={preset.dailyActivity} />
      <input type="hidden" name="stage" value={preset.femaleStage} />
      {preview ? <input type="hidden" name="agreement" value="yes" /> : <BuyerFields />}
      <CheckoutSubmitButton label={preview ? t.demoBuy : t.buy} />
      <p className="mo-note">دفع آمن ومشفّر · مدى / Apple Pay / Visa · دفعة واحدة بلا تجديد تلقائي</p>
    </form>
  );
}
