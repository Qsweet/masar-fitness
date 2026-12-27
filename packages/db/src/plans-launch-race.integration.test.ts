import type { DomainError, Result } from "@masar/domain";
import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";
import {
  changeProductVersion,
  getCatalogProduct,
  runPlansLaunch,
  staffActor,
  updateProductIdentity,
  type CatalogProductDetail,
  type Db,
} from "./index";
import {
  createDbClients,
  disconnectAll,
  resetCommerceTables,
  seedPlansLaunchWorld,
  TEST_NOW,
  unwrap,
  type PlansLaunchWorld,
} from "./test-support";

/**
 * حفظ من اللوحة أثناء تنفيذ الإطلاق (القرار 186): إما يسبق فيحترمه الأمر، أو يُرفض للموظف بتعارض. لا حفظ ناجح
 * يُكتب فوقه. قفل على بقية المنتجات يوقف الأمر في منتصفه، فيقع الحفظ في الفجوة نفسها كل مرة.
 */
const later = (minutes: number) => new Date(TEST_NOW.getTime() + minutes * 60_000);
const PANEL_AT = later(5);
const POLL_MS = 20;
const MONTH = "pi-one-month";
const WEEK = "pi-week-pass";
const OWN = [{ ar: "ميزة المالك", en: "Owner" }];

let clients: Db[] = [];
let db: Db;
let world: PlansLaunchWorld;

beforeAll(() => {
  clients = createDbClients(4);
  const [first] = clients;
  if (first === undefined) throw new Error("no client");
  db = first;
});

beforeEach(async () => {
  await resetCommerceTables(db);
  world = await seedPlansLaunchWorld(db);
});

afterAll(async () => {
  await resetCommerceTables(db);
  await disconnectAll(clients);
});

async function detail(slug: string): Promise<CatalogProductDetail> {
  const { id } = await db.product.findUniqueOrThrow({ where: { slug } });
  const found = await getCatalogProduct(db, world.clubId, id, later(30));
  if (found === undefined) throw new Error(slug);
  return found;
}

const pause = () => new Promise((resolve) => setTimeout(resolve, POLL_MS));

async function waiting(): Promise<number> {
  const [row] = await db.$queryRaw<{ count: number }[]>`
    SELECT count(*)::int AS count FROM pg_stat_activity
    WHERE datname = current_database() AND wait_event_type = 'Lock'`;
  return row?.count ?? 0;
}

type Edit = (client: Db, product: CatalogProductDetail) => Promise<Result<unknown, DomainError>>;

/** يشغّل الأمر والحفظ معًا، ويرجع نتيجتيهما والمنتج بعدهما. */
async function race(slug: string, edit: Edit) {
  const [, holder, launcher, panel] = clients;
  if (!holder || !launcher || !panel) throw new Error("no client");
  const form = await detail(slug);
  let release = (): void => undefined;
  const released = new Promise<void>((resolve) => {
    release = resolve;
  });
  let held = (): void => undefined;
  const holding = new Promise<void>((resolve) => {
    held = resolve;
  });
  const hold = holder.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id::text AS id FROM products
      WHERE club_id = ${world.clubId}::uuid AND id <> ${form.id}::uuid
      ORDER BY id FOR NO KEY UPDATE`;
    held();
    await released;
  });
  await holding;
  const launch = runPlansLaunch(launcher, {
    apply: true,
    clubSlug: world.clubSlug,
    staffEmail: world.staffEmail,
    data: world.data,
    clock: () => later(10),
  });
  while ((await waiting()) < 1) await pause();
  const progress = { settled: false };
  const save = edit(panel, form).finally(() => {
    progress.settled = true;
  });
  // الحفظ تم، أو ينتظر قفلًا يمسكه الأمر
  while (!progress.settled && (await waiting()) < 2) await pause();
  release();
  await hold;
  const [launched, saved] = await Promise.all([launch, save]);
  if (!saved.ok) {
    expect(saved.error.code).toBe("conflict");
  }
  return { launched, saved: saved.ok, after: await detail(slug) };
}

const target = (product: CatalogProductDetail) => ({
  productId: product.id,
  clubId: world.clubId,
  lockToken: product.lockToken,
  actor: staffActor(world.staffId),
  now: PANEL_AT,
});

function changeTerms(changes: { priceMinor?: number; benefits?: typeof OWN }): Edit {
  return (client, product) => {
    const version = product.currentVersion;
    if (version === null) throw new Error("no version");
    const { durationMonths, durationDays, bonusMonths, benefits } = version;
    return changeProductVersion(client, {
      ...target(product),
      terms: {
        priceMinor: version.price.amountMinor,
        durationMonths,
        durationDays,
        bonusMonths,
        benefits,
        ...changes,
      },
      canChangePublished: true,
    });
  };
}

const publishMonth = () =>
  db.product.update({
    where: { slug: MONTH },
    data: { status: "active", summaryAr: "نص", summaryEn: "Mine" },
  });

it("سعر الشهر المنشور خُفّض إلى 350 أثناء التنفيذ: يبقى 350", async () => {
  await publishMonth();
  const { launched, saved, after } = await race(MONTH, changeTerms({ priceMinor: 35_000 }));
  unwrap(launched);
  expect(after.currentVersion?.price.amountMinor).toBe(saved ? 35_000 : 43_000);
});

it("سعر الأسبوع المسودة غُيّر إلى 300: لا يُنشر به، والإطلاق كله مرفوض", async () => {
  const { launched, saved, after } = await race(WEEK, changeTerms({ priceMinor: 30_000 }));
  expect(launched.ok).toBe(!saved);
  expect(after.status).toBe(saved ? "draft" : "active");
  expect(after.currentVersion?.price.amountMinor).toBe(saved ? 30_000 : 22_700);
});

it("مزايا كتبها المالك للشهر المنشور أثناء التنفيذ: لا تُستبدل", async () => {
  await publishMonth();
  const { launched, saved, after } = await race(MONTH, changeTerms({ benefits: OWN }));
  unwrap(launched);
  if (saved) {
    expect(after.currentVersion?.benefits).toEqual(OWN);
  }
});

it("ملخص كتبه المالك لمسودة أثناء التنفيذ: يبقى، وتُنشر به", async () => {
  const summary = { ar: "ملخص المالك", en: "Owner summary" };
  const { launched, saved, after } = await race(MONTH, (client, product) =>
    updateProductIdentity(client, {
      ...target(product),
      identity: { name: product.name, tier: null, sortOrder: product.sortOrder, summary },
    }),
  );
  unwrap(launched);
  expect(after.status).toBe("active");
  if (saved) {
    expect(after.summary).toEqual(summary);
  }
});
