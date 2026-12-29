import "server-only";
import {
  ATTRIBUTION_COOKIE,
  CONSENT_COOKIE,
  decodeAttribution,
  effectiveConsent,
  type Attribution,
} from "@masar/domain";
import { cookies } from "next/headers";
import { logger } from "../logger";
import { touchFor } from "./stamp-order";

/**
 * حملة الزائر من كوكي الإسناد، لطلب التجربة والاستفسار (القرار 208). معرّف النقر يسقط بلا موافقة الإعلانات كما في
 * الطلب. تعذّر القراءة يُسجَّل ولا يمنع حفظ الطلب.
 */
export async function visitorAttribution(): Promise<Attribution | null> {
  try {
    const jar = await cookies();
    const attribution = decodeAttribution(jar.get(ATTRIBUTION_COOKIE)?.value);
    const ads = effectiveConsent(jar.get(CONSENT_COOKIE)?.value)?.ads ?? false;
    const last = touchFor(attribution?.last, ads);
    return last === null ? null : { first: touchFor(attribution?.first, ads) ?? last, last };
  } catch (error) {
    logger.error("tracking.lead_attribution_failed", { error });
    return null;
  }
}
