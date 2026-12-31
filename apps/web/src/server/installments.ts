import "server-only";
import { openInstallmentSettings } from "@masar/db";
import type { InstallmentSettings } from "@masar/domain";
import { bnplAvailability } from "@masar/payments";
import { cache } from "react";
import { isCheckoutEnabled } from "./checkout/flag";
import { currentInstallmentTerms } from "./contract/current";
import { getDb } from "./db";
import { logger } from "./logger";

/**
 * شروط التقسيط المباشر كما تظهر للزائر الآن (القرار 220)، أو null. مغلق، أو بلا شروط منشورة، أو تعذّرت قراءته: لا
 * يظهر منه شيء والصفحة كما هي. الشراء نفسه يعيد الفحص في معاملة الطلب.
 */
export const directInstallments = cache(
  async (productSlug: string | undefined): Promise<InstallmentSettings | null> => {
    if (productSlug === undefined || !isCheckoutEnabled()) {
      return null;
    }
    try {
      const settings = await openInstallmentSettings(getDb(), productSlug);
      return settings === null || (await currentInstallmentTerms()) === null ? null : settings;
    } catch (error) {
      logger.error("installments.read_failed", { error });
      return null;
    }
  },
);

/** كل طرق التقسيط المفتوحة الآن للباقات: مزوّدو الخادم وتقسيط النادي. */
export async function openInstallments(productSlug: string | undefined) {
  const direct = await directInstallments(productSlug);
  return { ...bnplAvailability(process.env), direct };
}
