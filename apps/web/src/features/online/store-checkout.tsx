import { randomUUID } from "node:crypto";
import { installmentsFor } from "@/config/installments";
import type { PurchaseAgreement } from "@masar/domain";
import { bnplAvailability } from "@masar/payments";
import { ContractText } from "@/components/contract/legal-text";
import { PaymentBrandLogos } from "@/components/ui/payment-brand-logos";
import { currentContract } from "@/server/contract/current";
import { contractText } from "@/server/contract/text";
import { initialOnlineCheckout } from "@/server/online/checkout-state";
import type { OnlinePresetQuery } from "@/server/online/gender";
import type { YallaContractView } from "./checkout-contract";
import { CheckoutForm } from "./checkout-form";
import { checkoutLabels } from "./checkout-labels";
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

/** عقد يلا ستارت المنشور للنموذج، أو null: النص والنسخة من القراءة نفسها. */
async function contractView(): Promise<YallaContractView | null> {
  const contract = await currentContract("yalla");
  return contract === null
    ? null
    : {
        version: contract.version,
        body: <ContractText text={contractText(contract)} locale="ar" heading="h4" />,
      };
}

export async function OfferCheckoutForm({
  slug,
  versionId,
  termsVersion,
  legalVersions,
  amountMinor,
  accessDays,
  preview,
  preset,
  email,
}: {
  readonly slug: string;
  readonly versionId: string;
  readonly termsVersion: string;
  /** نسختا صفحتي يلا ستارت القانونيتين المنشورتين، أو null قبل نشرهما معًا. */
  readonly legalVersions: PurchaseAgreement | null;
  readonly amountMinor: number;
  readonly accessDays: number;
  readonly preview: boolean;
  readonly preset: OnlinePresetQuery;
  /** بريد الحساب المفتوح: يُكتب سلفًا ليمدّده الشراء. فارغ لغيره. */
  readonly email: string;
}) {
  const bnpl = installmentsFor(bnplAvailability(process.env), [{ accessDays }]);
  return (
    <CheckoutForm
      initial={initialOnlineCheckout(legalVersions, email)}
      contract={await contractView()}
      labels={checkoutLabels}
      preview={preview}
      footer={<PaymentBrandLogos showTabby={bnpl.tabby} showTamara={bnpl.tamara} />}
    >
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
    </CheckoutForm>
  );
}
