import { ok } from "@masar/domain";
import { describe, expect, it, vi } from "vitest";
import type { Db } from "../client";
import { inTransaction } from "../commerce/transaction";
import { retryOnDeadlock } from "./deadlock-retry";

const root = {
  $transaction: (work: (tx: object) => Promise<unknown>) => work({}),
} as unknown as Db;
const deadlock = new Error("Raw query failed. Code: `40P01`. Message: `deadlock detected`");

describe("إعادة المعاملة بعد تشابك الأقفال", () => {
  it("تُعاد حتى تنجح", async () => {
    const work = vi.fn().mockRejectedValueOnce(deadlock).mockResolvedValue("تم");
    await expect(retryOnDeadlock(root, work)).resolves.toBe("تم");
    expect(work).toHaveBeenCalledTimes(2);
  });

  it("تتوقف بعد ثلاث، ولا تعيد خطأً آخر، ولا داخل معاملة أوسع", async () => {
    const stuck = vi.fn().mockRejectedValue(deadlock);
    await expect(retryOnDeadlock(root, stuck)).rejects.toBe(deadlock);
    expect(stuck).toHaveBeenCalledTimes(3);
    const other = vi.fn().mockRejectedValue(new Error("23514"));
    await expect(retryOnDeadlock(root, other)).rejects.toThrow("23514");
    expect(other).toHaveBeenCalledTimes(1);
    const inner = vi.fn().mockRejectedValue(deadlock);
    await inTransaction(root, async (tx) => {
      await expect(retryOnDeadlock(tx, inner)).rejects.toBe(deadlock);
      return ok(null);
    });
    expect(inner).toHaveBeenCalledTimes(1);
  });
});
