import type { createDigitalTier as createTier } from "@masar/db";
import { DomainError, err, ok } from "@masar/domain";
import { beforeEach, describe, expect, it, vi } from "vitest";

/** إنشاء مدة يلا ستارت من اللوحة عند حدّه (القرار 174). الكتابة نفسها مختبرة في `packages/db`. */
const PRODUCT_ID = "018f4e2a-0000-7000-8000-0000000000b1";
const SOURCE_ID = "018f4e2a-0000-7000-8000-0000000000a1";
const PROGRAMS = "/admin/online/programs";

const redirect = vi.fn((path: string) => {
  throw new Error(`NEXT_REDIRECT ${path}`);
});
vi.mock("next/navigation", () => ({ redirect }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
const requireStaff = vi.fn();
vi.mock("../guard", () => ({ requireStaff }));
const createDigitalTier = vi.fn<typeof createTier>();
vi.mock("@masar/db", () => ({ createDigitalTier, staffActor: (id: string) => `staff:${id}` }));
vi.mock("@/server/db", () => ({ getDb: () => ({}) }));

const { createDigitalTierAction } = await import("./online-tiers");

async function submit(overrides: Record<string, string> = {}): Promise<string> {
  const fields = {
    productId: PRODUCT_ID,
    sourceVersionId: SOURCE_ID,
    slug: "yalla-week",
    nameAr: "أسبوع",
    nameEn: "One week",
    summaryAr: "",
    summaryEn: "",
    sortOrder: "",
    price: "199",
    accessDays: "7",
    ...overrides,
  };
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) {
    data.set(key, value);
  }
  await expect(createDigitalTierAction(data)).rejects.toThrow("NEXT_REDIRECT");
  return redirect.mock.lastCall?.[0] ?? "";
}

beforeEach(() => {
  vi.clearAllMocks();
  requireStaff.mockResolvedValue({
    staff: { id: "staff-1", clubId: "session-club", role: "owner" },
  });
  createDigitalTier.mockResolvedValue(ok({ productId: PRODUCT_ID, replayed: false }));
});

describe("createDigitalTierAction", () => {
  it("النادي والفاعل من الجلسة، والسعر بالهللة، ثم صفحة المنتج للنشر", async () => {
    expect(await submit({ clubId: "form-club" })).toBe(`/admin/sales/plans/${PRODUCT_ID}`);
    expect(requireStaff).toHaveBeenCalledWith("catalog.write");
    expect(createDigitalTier.mock.lastCall?.[1]).toMatchObject({
      productId: PRODUCT_ID,
      clubId: "session-club",
      sourceVersionId: SOURCE_ID,
      staffId: "staff-1",
      tier: { slug: "yalla-week", priceMinor: 19_900, accessDays: 7 },
    });
  });

  it.each([
    ["مدة خارج القائمة", { accessDays: "14" }],
    ["سعر صفر", { price: "0" }],
    ["معرّف مشوّه", { slug: "Yalla Week" }],
    ["اسم ناقص", { nameEn: "" }],
    ["مصدر ليس معرّفًا", { sourceVersionId: "x" }],
  ])("%s: لا كتابة", async (_label, overrides) => {
    expect(await submit(overrides)).toBe(`${PROGRAMS}?error=tier_invalid`);
    expect(createDigitalTier).not.toHaveBeenCalled();
  });

  it("المعرّف المأخوذ والمصدر المفقود برسالتيهما", async () => {
    createDigitalTier.mockResolvedValue(err(new DomainError("conflict", "catalog.slug_taken")));
    expect(await submit()).toBe(`${PROGRAMS}?error=slug_taken`);
    createDigitalTier.mockResolvedValue(
      err(new DomainError("not_found", "catalog.product_not_found")),
    );
    expect(await submit()).toBe(`${PROGRAMS}?error=not_found`);
  });
});
