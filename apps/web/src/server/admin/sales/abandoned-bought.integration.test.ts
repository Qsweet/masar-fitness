import { createDb, createOrder, markOrderPaid, type Db } from "@masar/db";
import {
  createPlan,
  createTestClub,
  orderInput,
  resetCommerceTables,
  TEST_PROVIDER,
  testBuyer,
  testDatabaseUrl,
  testPhone,
  unwrap,
} from "@masar/db/test-support";
import { afterAll, beforeAll, expect, it, vi } from "vitest";

/** القرار 211: من ترك طلبًا ثم اشترى بغيره لا يُتابَع على الأول. */
const PRICE = 95_000;
const NOW = new Date("2027-01-10T07:00:00Z");
const db: Db = createDb(testDatabaseUrl());
let clubId = "";

vi.mock("@/server/db", () => ({ getDb: () => db }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/server/public-origin", () => ({ clubOrigin: () => "https://club.example.test" }));
vi.mock("@/server/admin/guard", () => ({
  requireStaff: () => Promise.resolve({ staff: { id: "staff", clubId, role: "owner" } }),
}));

const { listAbandonedOrders } = await import("./abandoned");
const { revealAbandonedWhatsAppAction } = await import("../actions/abandoned");
const at = (minutes: number) => new Date(NOW.getTime() + minutes * 60_000);

beforeAll(async () => {
  await resetCommerceTables(db);
  clubId = await createTestClub(db);
});
afterAll(async () => {
  await resetCommerceTables(db);
  await db.$disconnect();
});

it("يخرج طلبه الأول من القائمة ولا يُفتح واتساب له، وطلب بدأه بعد الشراء يبقى", async () => {
  const plan = await createPlan(db, clubId, { priceMinor: PRICE, durationMonths: 3 });
  const order = async (now: Date) => {
    const input = orderInput(plan.slug, PRICE, { buyer: testBuyer(testPhone(3)), now });
    return unwrap(await createOrder(db, input)).orderId;
  };
  const listed = async () => (await listAbandonedOrders(clubId, at(120))).map((row) => row.id);
  const left = await order(NOW);
  const paid = await order(at(40));
  expect(await listed()).toEqual(expect.arrayContaining([left, paid]));
  const payment = {
    provider: TEST_PROVIDER,
    providerPaymentId: `tp_${paid}`,
    amountMinor: PRICE,
    currency: "SAR",
  };
  unwrap(await markOrderPaid(db, { orderId: paid, payment, actor: "provider", now: at(41) }));
  expect(await listed()).toEqual([]);
  expect(await revealAbandonedWhatsAppAction(left)).toEqual({
    ok: false,
    whatsappUrl: null,
    outcome: "bought_since",
  });
  const again = await order(at(60));
  expect(await listed()).toEqual([again]);
});
