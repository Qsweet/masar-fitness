/** التقسيط المباشر في الاختبارات (القرار 220). النص اختبار لا شروط فعلية. */
import { createHash } from "node:crypto";
import {
  installmentOffer,
  installmentOfferKey,
  OWNER_INSTALLMENT_SETTINGS,
  parseBuyerName,
  type InstallmentFrequency,
} from "@masar/domain";
import type { Db } from "../client";
import { ensureVerifiedCustomer, type CreateOrderInput } from "../commerce";
import type { InstallmentRequest } from "../installments/write-plan";
import { orderInput, testBuyer, unwrap } from "./commerce-orders";

const CONTENT = "شروط تقسيط تجريبية";
export const TEST_SIGNER = "سارة العتيبي";
export const TEST_INSTALLMENT_TERMS = {
  brand: "club",
  content: CONTENT,
  version: createHash("sha256").update(CONTENT, "utf8").digest("hex"),
} as const;

export async function setInstallmentsEnabled(
  db: Db,
  clubId: string,
  enabled: boolean,
): Promise<void> {
  const { firstPaymentMinor, counts, graceDays, freezeDays } = OWNER_INSTALLMENT_SETTINGS;
  await db.installmentSettings.upsert({
    where: { clubId },
    create: {
      clubId,
      firstPaymentMinor,
      weeklyCount6: counts.halfYear.weekly,
      monthlyCount6: counts.halfYear.monthly,
      weeklyCount12: counts.year.weekly,
      monthlyCount12: counts.year.monthly,
      graceDays,
      freezeDays,
      enabled,
      updatedAt: new Date(),
    },
    update: { enabled },
  });
}

/** اختيار التقسيط لباقة سنة بقيم المالك. */
export function yearInstallments(
  totalMinor: number,
  frequency: InstallmentFrequency = "monthly",
): InstallmentRequest {
  const offer = installmentOffer(OWNER_INSTALLMENT_SETTINGS, {
    totalMinor,
    term: "year",
    frequency,
  });
  if (offer === null) {
    throw new Error("سعر اختبار لا يُقسَّط");
  }
  return {
    frequency,
    offerKey: installmentOfferKey(offer),
    terms: TEST_INSTALLMENT_TERMS,
    signerName: unwrap(parseBuyerName(TEST_SIGNER)),
  };
}

/** مدخل طلب سنة مقسَّط لعميل أثبت جواله. */
export async function installmentOrderInput(
  db: Db,
  plan: { readonly clubId: string; readonly slug: string; readonly priceMinor: number },
  phone: string,
  overrides: Partial<CreateOrderInput> = {},
): Promise<CreateOrderInput> {
  const buyer = testBuyer(phone);
  return orderInput(plan.slug, plan.priceMinor, {
    buyer,
    verifiedCustomerId: await ensureVerifiedCustomer(db, plan.clubId, buyer.mobile),
    installments: yearInstallments(plan.priceMinor),
    ...overrides,
  });
}
