import "server-only";
import {
  hasActiveMembership,
  listPublicCoaches,
  listServiceOfferings,
  type PublicCoach,
  type ServiceOffering,
} from "@masar/db";
import type { ProgramId, ServiceCategory } from "@masar/domain";
import { readAuthenticatedCustomer } from "../account/session";
import { agreementLinks } from "../checkout/agreement";
import { getPublishedContent } from "../content/site-content";
import { getDb } from "../db";
import { logger } from "../logger";
import { isServicesEnabled } from "./flag";

export const PROGRAM_CATEGORIES = {
  personalTraining: "personal_training",
  rehab: "rehab",
  swimming: "swimming",
} as const satisfies Record<ProgramId, ServiceCategory>;

/** من ينظر: زائر بلا جلسة، أو صاحب جلسة باشتراك ساري، أو صاحب جلسة بلا اشتراك ساري. */
export type OfferViewer = "guest" | "member" | "not_member";

export interface ProgramOffer {
  readonly offerings: readonly ServiceOffering[];
  readonly coaches: readonly PublicCoach[];
  readonly viewer: OfferViewer;
}

/** لا يُسأل عن الجلسة إلا حين يوجد سعر أعضاء يُعرض. */
async function viewerOf(offerings: readonly ServiceOffering[], now: Date): Promise<OfferViewer> {
  if (offerings.every((offering) => offering.memberPrice === null)) {
    return "guest";
  }
  const auth = await readAuthenticatedCustomer();
  if (auth === null) {
    return "guest";
  }
  return (await hasActiveMembership(getDb(), auth.customerId, now)) ? "member" : "not_member";
}

async function loadOffer(id: ProgramId): Promise<ProgramOffer | null> {
  const now = new Date();
  const category = PROGRAM_CATEGORIES[id];
  const { settings } = await getPublishedContent("ar");
  const offerings = await listServiceOfferings(getDb(), {
    category,
    facilityHours: settings["club.hours"],
    termsPublished: agreementLinks(settings, "ar") !== null,
    now,
  });
  if (offerings.length === 0) {
    return null;
  }
  const coaches = await listPublicCoaches(getDb(), category);
  return { offerings, coaches, viewer: await viewerOf(offerings, now) };
}

/**
 * باقات البرنامج ومدربوه حين يُباع من الموقع (القرار 181)، أو null فتبقى الصفحة بزر واتساب: العلم مغلق
 * (بلا أي قراءة)، أو لا باقة مكتملة، أو تعذّرت القراءة.
 */
export async function getProgramOffer(id: ProgramId): Promise<ProgramOffer | null> {
  if (!isServicesEnabled()) {
    return null;
  }
  try {
    return await loadOffer(id);
  } catch (error) {
    logger.error("services.offer_read_failed", { error });
    return null;
  }
}
