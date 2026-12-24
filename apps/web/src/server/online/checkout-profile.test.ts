import { Prisma } from "@masar/db";
import { beforeEach, expect, it, vi } from "vitest";
import { seedCheckoutProfile } from "./checkout-profile";

const updateMany = vi.hoisted(() => vi.fn());
vi.mock("../db", () => ({ getDb: () => ({ digitalEnrollment: { updateMany } }) }));
const protect = vi.hoisted(() => vi.fn(() => "sealed"));
vi.mock("./vault", () => ({ protect }));

beforeEach(() => {
  updateMany.mockReset();
});

it("يتجاهل نموذجًا بلا تخصيص", async () => {
  await seedCheckoutProfile("order", new FormData());
  expect(updateMany).not.toHaveBeenCalled();
});

it("يشترط غياب الملف وعدم المنح داخل الكتابة ويتقبل عدم التعديل عند التكرار", async () => {
  const form = new FormData();
  form.set("gender", "male");
  updateMany.mockResolvedValueOnce({ count: 0 });
  await seedCheckoutProfile("order", form);
  expect(updateMany).toHaveBeenCalledWith({
    where: {
      orderId: "order",
      grantedAt: null,
      profileRevision: 0,
      profile: { equals: Prisma.DbNull },
    },
    data: { profile: "sealed" },
  });
});

it("لا يزرع عمرًا أو حركة أو هدفًا لم يخترها المشتري (القرار 145)", async () => {
  const form = new FormData();
  form.set("gender", "male");
  await seedCheckoutProfile("order", form);
  expect(protect).toHaveBeenLastCalledWith(
    { gender: "male", femaleStage: "standard" },
    "profile:order",
  );
  for (const [key, value] of [
    ["age", "31_45"],
    ["activity", "desk"],
    ["goal", "muscle"],
  ] as const)
    form.set(key, value);
  await seedCheckoutProfile("order", form);
  expect(protect).toHaveBeenLastCalledWith(
    {
      gender: "male",
      femaleStage: "standard",
      ageBracket: "31_45",
      dailyActivity: "desk",
      goalId: "muscle",
    },
    "profile:order",
  );
});
