import { PLANS_LAUNCH_2027, type PlansLaunchData } from "../catalog-admin/plans-launch-data";
import { runPriceImport } from "../catalog-admin/price-import-run";
import type { Db } from "../client";
import { TEST_NOW, type TestProduct } from "./commerce-constants";
import { createApprovedDigitalProgram, type ApprovedDigitalProgram } from "./digital-fixtures";
import {
  IMPORT_SLUG_PREFIX,
  seedPriceImportWorld,
  TEST_PRICES,
  type PriceImportWorld,
} from "./price-import-fixtures";

const MINUTE_MS = 60_000;
const HIDDEN_DAYS = 42;
const PROGRAM_PRICE = 49_900;
const CLUB_BENEFITS = [
  "صالة الحديد",
  "التمارين الوظيفية",
  "الحصص الجماعية",
  "المسبح",
  "الجاكوزي",
  "الساونا",
  "البخار",
  "شهر مجانًا",
];

export interface PlansLaunchWorld extends PriceImportWorld {
  readonly data: PlansLaunchData;
  /** برنامج 42 يومًا الذي يخفيه الإطلاق. */
  readonly hidden: ApprovedDigitalProgram;
}

async function setBenefits(db: Db, plan: TestProduct): Promise<void> {
  await db.productBenefit.deleteMany({ where: { versionId: plan.versionId } });
  await db.productBenefit.createMany({
    data: CLUB_BENEFITS.map((label, sortOrder) => ({
      versionId: plan.versionId,
      labelAr: label,
      labelEn: `en ${label}`,
      sortOrder,
    })),
  });
}

/** كتالوج الإنتاج بعد `prices:import --apply`: سبع مسودات بلا نصوص، وبرنامجا 30 و42 يومًا بـ499. */
export async function seedPlansLaunchWorld(db: Db): Promise<PlansLaunchWorld> {
  const world = await seedPriceImportWorld(db);
  const hidden = await createApprovedDigitalProgram(
    db,
    world.clubId,
    PROGRAM_PRICE,
    { sessions: [] },
    HIDDEN_DAYS,
  );
  await setBenefits(db, world.quarter);
  const { rename, hide } = PLANS_LAUNCH_2027;
  await db.product.update({
    where: { id: world.program.program.productId },
    data: { nameAr: rename.from },
  });
  await db.product.update({ where: { id: world.year.productId }, data: { nameAr: "12 شهرا" } });
  for (const [sortOrder, plan] of [world.quarter, world.half, world.year].entries()) {
    await db.product.update({ where: { id: plan.productId }, data: { sortOrder } });
  }
  const imported = await runPriceImport(db, {
    apply: true,
    clubSlug: world.clubSlug,
    staffEmail: world.staffEmail,
    data: TEST_PRICES,
    now: new Date(TEST_NOW.getTime() + MINUTE_MS),
  });
  if (!imported.ok) {
    throw imported.error;
  }
  return {
    ...world,
    hidden,
    data: {
      ...PLANS_LAUNCH_2027,
      products: PLANS_LAUNCH_2027.products.map((line) => ({
        ...line,
        slug: `${IMPORT_SLUG_PREFIX}${line.slug}`,
      })),
      rename: { ...rename, slug: world.program.program.slug },
      hide: { ...hide, slug: hidden.program.slug },
    },
  };
}
