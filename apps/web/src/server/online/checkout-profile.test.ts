import { Prisma } from "@masar/db";
import { beforeEach, expect, it, vi } from "vitest";
import { seedCheckoutProfile } from "./checkout-profile";

const updateMany = vi.hoisted(() => vi.fn());
vi.mock("../db", () => ({ getDb: () => ({ digitalEnrollment: { updateMany } }) }));
vi.mock("./vault", () => ({ protect: () => "sealed" }));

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
