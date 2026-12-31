import { ok, OWNER_INSTALLMENT_SETTINGS } from "@masar/domain";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { StaffContext } from "../session";

/** شروط التقسيط بقاعدة مستبدلة: المراجعة قبل الكتابة، والمعاينة للباقتين وحدهما. */
const NOW = new Date("2026-12-31T09:00:00Z");
const updateInstallmentSettings = vi.fn(() => Promise.resolve(ok({ changed: true })));
const plan = (slug: string, paidMonths: number, amountMinor: number) => ({
  slug,
  paidMonths,
  bonusMonths: 0,
  price: { amountMinor, currency: "SAR" },
});
vi.mock("@masar/db", () => ({
  getInstallmentSettings: () =>
    Promise.resolve({ settings: OWNER_INSTALLMENT_SETTINGS, lockToken: "0" }),
  updateInstallmentSettings,
  listClubMembershipPlans: () =>
    Promise.resolve([
      plan("one-month", 1, 43_000),
      plan("three-months", 3, 69_900),
      plan("six-months", 6, 99_900),
      plan("one-year", 12, 149_900),
    ]),
  staffActor: (id: string) => `staff:${id}`,
}));
vi.mock("../../db", () => ({ getDb: () => ({}) }));

const { installmentPreviews, installmentValues, saveInstallmentSettings } =
  await import("./installments");
const context = { staff: { id: "s1", clubId: "club-1" } } as unknown as StaffContext;
const values = { ...installmentValues(OWNER_INSTALLMENT_SETTINGS) };

afterEach(() => {
  vi.clearAllMocks();
});

describe("التقسيط في اللوحة", () => {
  it("المراجعة لا تكتب، والتأكيد يكتب برمز القفل", async () => {
    const input = { lockToken: "0", values: { ...values, graceDays: "5" } };
    const review = await saveInstallmentSettings(context, { ...input, intent: "save" }, NOW);
    expect(review.ok && review.value.kind).toBe("review");
    expect(updateInstallmentSettings).not.toHaveBeenCalled();
    const saved = await saveInstallmentSettings(context, { ...input, intent: "confirm" }, NOW);
    expect(saved).toEqual({ ok: true, value: { kind: "saved" } });
    expect(updateInstallmentSettings).toHaveBeenCalledWith(
      {},
      expect.objectContaining({
        clubId: "club-1",
        lockToken: "0",
        settings: { ...OWNER_INSTALLMENT_SETTINGS, graceDays: 5 },
      }),
    );
  });

  it("القيم نفسها أو قيمة خاطئة: رفض بلا كتابة", async () => {
    const same = await saveInstallmentSettings(
      context,
      { lockToken: "0", values, intent: "save" },
      NOW,
    );
    expect(!same.ok && same.error.error).toBe("installments.no_changes");
    const bad = await saveInstallmentSettings(
      context,
      { lockToken: "0", values: { ...values, monthlyHalfYear: "9" }, intent: "confirm" },
      NOW,
    );
    expect(!bad.ok && bad.error.fields).toEqual({ monthlyHalfYear: "installments.count_invalid" });
    expect(updateInstallmentSettings).not.toHaveBeenCalled();
  });

  it("المعاينة لباقتي 6 أشهر وسنة وحدهما", async () => {
    const previews = await installmentPreviews("club-1", OWNER_INSTALLMENT_SETTINGS, NOW);
    expect(previews.map(({ plan: { slug }, frequency }) => `${slug}:${frequency}`)).toEqual([
      "six-months:weekly",
      "six-months:monthly",
      "one-year:weekly",
      "one-year:monthly",
    ]);
  });
});
