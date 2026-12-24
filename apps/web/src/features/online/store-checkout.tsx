import { randomUUID } from "node:crypto";
import { bnplAvailability } from "@masar/payments";
import { PaymentBrandLogos } from "@/components/ui/payment-brand-logos";
import { online as t } from "@/i18n/dictionaries/online-ar";
import type { OnlinePresetQuery } from "@/server/online/gender";
import { buyOnline } from "@/server/online/purchase-actions";
import { CheckoutSubmitButton } from "./checkout-submit";
import { ClubLink } from "./club-link";
import { ACTIVITY_LABELS, AGE_LABELS, FEMALE_STAGE_LABELS } from "./online-display";
import { getGoalsForGender } from "./yalla-start-lab-sim";

export function PresetRecap({ preset }: { readonly preset: OnlinePresetQuery }) {
  const goalLabel = preset.goalId && getGoalsForGender(preset.gender)[preset.goalId].label;
  const stageLabel = preset.gender === "female" ? FEMALE_STAGE_LABELS[preset.femaleStage] : "";
  const items = [
    preset.gender === "female" ? "مخصّص للنساء" : "مخصّص للرجال",
    goalLabel ? `الهدف: ${goalLabel}` : null,
    preset.weightKg ? `الوزن: ${String(preset.weightKg)} كجم` : null,
    preset.days ? `${String(preset.days)} أيام/أسبوع` : null,
    preset.ageBracket ? AGE_LABELS[preset.ageBracket] : null,
    preset.dailyActivity ? ACTIVITY_LABELS[preset.dailyActivity] : null,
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

function BuyerConsents() {
  return (
    <>
      <label className="mo-tick">
        <input type="checkbox" name="adult" value="yes" required />
        {t.age}
      </label>
      <label className="mo-tick">
        <input type="checkbox" name="agreement" value="yes" required />
        <span>
          أوافق على{" "}
          <ClubLink path="/terms" newTab>
            الشروط والأحكام
          </ClubLink>{" "}
          و
          <ClubLink path="/privacy" newTab>
            سياسة الخصوصية
          </ClubLink>{" "}
          و
          <ClubLink path="/returns" newTab>
            سياسة الاسترجاع
          </ClubLink>
          .
        </span>
      </label>
    </>
  );
}

function BuyerFields() {
  return (
    <>
      <label>
        {t.name}
        <input
          name="name"
          autoComplete="name"
          maxLength={120}
          placeholder="مثال: خالد العتيبي"
          required
        />
      </label>
      <label>
        {t.email}
        <input
          name="email"
          type="email"
          inputMode="email"
          dir="ltr"
          autoComplete="email"
          maxLength={254}
          placeholder="name@example.com"
          required
        />
      </label>
      <label>
        {t.mobile}
        <input
          name="mobile"
          type="tel"
          inputMode="tel"
          dir="ltr"
          autoComplete="tel"
          maxLength={32}
          placeholder="05xxxxxxxx"
          required
        />
      </label>
      <details className="mo-terms">
        <summary>هل لديك كود خصم؟</summary>
        <label>
          أدخل كود الخصم
          <input
            name="coupon"
            autoComplete="off"
            maxLength={32}
            placeholder="مثال: VIP"
            dir="ltr"
          />
        </label>
      </details>
      <BuyerConsents />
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
      {preset.goalId && <input type="hidden" name="goal" value={preset.goalId} />}
      {preset.weightKg !== undefined && (
        <input type="hidden" name="weight" value={preset.weightKg} />
      )}
      {preset.days !== undefined && <input type="hidden" name="days" value={preset.days} />}
      {preset.ageBracket && <input type="hidden" name="age" value={preset.ageBracket} />}
      {preset.dailyActivity && <input type="hidden" name="activity" value={preset.dailyActivity} />}
      <input type="hidden" name="stage" value={preset.femaleStage} />
      {preview ? <input type="hidden" name="agreement" value="yes" /> : <BuyerFields />}
      <CheckoutSubmitButton label={preview ? t.demoBuy : t.buy} />
      <PaymentBrandLogos
        showTabby={bnplAvailability(process.env).tabby}
        showTamara={bnplAvailability(process.env).tamara}
      />
    </form>
  );
}
