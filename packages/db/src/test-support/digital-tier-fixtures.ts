import { randomUUID } from "node:crypto";
import { validateDigitalTier, type DigitalTierDraft } from "@masar/domain";
import {
  changeDigitalOffer,
  type ChangeDigitalOfferInput,
} from "../catalog-admin/change-digital-offer";
import { createDigitalTier } from "../catalog-admin/digital-tier";
import { getCatalogProduct } from "../catalog-admin/product-detail";
import { setProductStatus } from "../catalog-admin/product-status";
import type { Db } from "../client";
import { staffActor } from "../staff/audit";
import { createOrder } from "../commerce/create-order";
import { markOrderPaid } from "../commerce/mark-order-paid";
import { TEST_NOW } from "./commerce-constants";
import { createTestClub } from "./commerce-fixtures";
import { orderInput, unwrap } from "./commerce-orders";
import {
  createApprovedDigitalProgram,
  TEST_DIGITAL_ACCESS_DAYS,
  type ApprovedDigitalProgram,
} from "./digital-fixtures";
import { createTestStaff } from "./staff-fixtures";

/** عالم اختبارات مدد يلا ستارت (القرار 174): نادٍ، مالك، وبرنامج معتمد محتواه `TIER_CONTENT`. */
export const TIER_BASE_PRICE = 49_900;
export const TIER_CONTENT = { sessions: [], meals: ["a"] };
const MINUTE_MS = 60_000;
export const tierLater = (minutes: number) => new Date(TEST_NOW.getTime() + minutes * MINUTE_MS);

export interface TierWorld {
  readonly db: Db;
  readonly clubId: string;
  readonly staffId: string;
  readonly base: ApprovedDigitalProgram;
}

export async function createTierWorld(db: Db): Promise<TierWorld> {
  const clubId = await createTestClub(db, { membershipStartRule: null });
  const staffId = (await createTestStaff(db, clubId, { role: "owner" })).id;
  const base = await createApprovedDigitalProgram(db, clubId, TIER_BASE_PRICE, TIER_CONTENT);
  return { db, clubId, staffId, base };
}

export function tierDraft(slug: string, accessDays: number, price = "199"): DigitalTierDraft {
  const checked = validateDigitalTier({
    slug,
    nameAr: "أسبوع",
    nameEn: "One week",
    summaryAr: "وصول أسبوع",
    summaryEn: "One week of access",
    sortOrder: "1",
    price,
    accessDays: String(accessDays),
  });
  if (!checked.ok) {
    throw new Error(JSON.stringify(checked.error));
  }
  return checked.value;
}

export function createTier(
  world: TierWorld,
  slug: string,
  accessDays: number,
  productId: string = randomUUID(),
) {
  return createDigitalTier(world.db, {
    productId,
    clubId: world.clubId,
    sourceVersionId: world.base.program.versionId,
    tier: tierDraft(slug, accessDays),
    staffId: world.staffId,
    actor: staffActor(world.staffId),
    now: tierLater(1),
  });
}

export async function currentTierVersion(
  world: TierWorld,
  productId: string,
  now: Date,
): Promise<string> {
  const product = await getCatalogProduct(world.db, world.clubId, productId, now);
  return product?.currentVersion?.id ?? "";
}

export async function publishTier(world: TierWorld, productId: string, now: Date) {
  const product = await getCatalogProduct(world.db, world.clubId, productId, now);
  return setProductStatus(world.db, {
    productId,
    clubId: world.clubId,
    lockToken: product?.lockToken ?? "",
    action: "publish",
    confirmLast: false,
    actor: staffActor(world.staffId),
    now,
  });
}

const CHANGE_AT_MINUTES = 5;

export function changeTierOffer(
  world: TierWorld,
  versionId: string,
  overrides: Partial<ChangeDigitalOfferInput> = {},
  client: Db = world.db,
) {
  return changeDigitalOffer(client, {
    versionId,
    clubId: world.clubId,
    accessDays: TEST_DIGITAL_ACCESS_DAYS,
    content: TIER_CONTENT,
    auditData: () => ({}),
    canChangePublished: true,
    staffId: world.staffId,
    actor: staffActor(world.staffId),
    now: tierLater(CHANGE_AT_MINUTES),
    ...overrides,
  });
}

/** يشتري البرنامج ويدفعه، ويرجع اشتراكه. */
export async function buyDigital(
  world: TierWorld,
  product: { readonly slug: string; readonly versionId: string; readonly priceMinor: number },
  now: Date,
) {
  const { db } = world;
  const input = orderInput(product.slug, product.priceMinor, {
    now,
    digital: { ...world.base.checkout, versionId: product.versionId },
  });
  const { orderId } = unwrap(await createOrder(db, input));
  const payment = {
    provider: "test",
    providerPaymentId: orderId,
    amountMinor: product.priceMinor,
    currency: "SAR",
  };
  unwrap(await markOrderPaid(db, { orderId, now, actor: "provider", payment }));
  return db.digitalEnrollment.findUniqueOrThrow({ where: { orderId } });
}
