import "server-only";
import {
  earnsMemberPrice,
  listPublicCoaches,
  listServiceOfferings,
  nextSlotByCoach,
  type PublicCoach,
  type ServiceOffering,
} from "@masar/db";
import { PROGRAM_IDS, type Money, type ProgramId, type ServiceCategory } from "@masar/domain";
import { refreshClubMember } from "@/server/account/club-member";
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
  /** أقرب موعد يُحجز لكل مدرب بمعرّفه. */
  readonly nextSlots: ReadonlyMap<string, Date>;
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
  await refreshClubMember(auth, now);
  return (await earnsMemberPrice(getDb(), auth.customerId, now)) ? "member" : "not_member";
}

async function loadOfferings(id: ProgramId, now: Date) {
  const { settings } = await getPublishedContent("ar");
  const query = { category: PROGRAM_CATEGORIES[id], facilityHours: settings["club.hours"], now };
  const offerings = await listServiceOfferings(getDb(), {
    ...query,
    termsPublished: agreementLinks(settings, "ar") !== null,
  });
  return { query, offerings };
}

async function loadOffer(id: ProgramId): Promise<ProgramOffer | null> {
  const now = new Date();
  const { query, offerings } = await loadOfferings(id, now);
  if (offerings.length === 0) {
    return null;
  }
  const [coaches, nextSlots, viewer] = await Promise.all([
    listPublicCoaches(getDb(), query.category),
    nextSlotByCoach(getDb(), query),
    viewerOf(offerings, now),
  ]);
  return { offerings, coaches, nextSlots, viewer };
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

export type ProgramPrices = Readonly<Partial<Record<ProgramId, readonly Money[]>>>;

/**
 * أسعار الباقات المعروضة للبيع لكل برنامج، لبطاقات الرئيسية: السعر المعلن لكل زائر، بلا قراءة جلسة. برنامج لا
 * يُباع من الموقع (أو تعذّرت قراءته) بلا سطر هنا، فتقول بطاقته «السعر عند التواصل».
 */
export async function getProgramPrices(): Promise<ProgramPrices> {
  if (!isServicesEnabled()) {
    return {};
  }
  try {
    const now = new Date();
    const rows = await Promise.all(
      PROGRAM_IDS.map(async (id) => {
        const { offerings } = await loadOfferings(id, now);
        return [id, offerings.map((offering) => offering.price)] as const;
      }),
    );
    return Object.fromEntries(rows);
  } catch (error) {
    logger.error("services.prices_read_failed", { error });
    return {};
  }
}
