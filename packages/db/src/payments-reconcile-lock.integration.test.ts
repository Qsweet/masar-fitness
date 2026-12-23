import { setTimeout as sleep } from "node:timers/promises";
import { PrismaPg } from "@prisma/adapter-pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PrismaClient } from "./generated/prisma/client";
import { createDb, withReconcileLock, type Db } from "./index";
import { testDatabaseUrl } from "./test-support";

/**
 * معاملة القفل خاملة عمدًا مدة الدورة (حتى 5 دقائق)، ومهلة خمول المعاملات في `createDb` ‏30 ثانية. هنا مهلة
 * أقصر على اتصال القفل ودورة أطول منها: القفل يبقى والنتيجة تعود.
 */
const IDLE_LIMIT_MS = 300;
const CYCLE_MS = 1_200;
const MAX_CYCLE_MS = 20_000;

let holder: Db;
let other: Db;

beforeAll(() => {
  holder = new PrismaClient({
    adapter: new PrismaPg({
      connectionString: testDatabaseUrl(),
      max: 1,
      idle_in_transaction_session_timeout: IDLE_LIMIT_MS,
    }),
  });
  other = createDb(testDatabaseUrl());
});

afterAll(async () => {
  await holder.$disconnect();
  await other.$disconnect();
});

async function idleLimit(): Promise<string | undefined> {
  const rows = await holder.$queryRaw<{ value: string }[]>`
    SELECT current_setting('idle_in_transaction_session_timeout') AS value`;
  return rows[0]?.value;
}

describe("withReconcileLock مع مهلة خمول المعاملات", () => {
  it("دورة أطول من المهلة: لا تبدأ ثانية معها، وتعود نتيجتها، والمهلة تعود بعدها", async () => {
    const first = await withReconcileLock(holder, MAX_CYCLE_MS, async () => {
      await sleep(CYCLE_MS);
      const during = await withReconcileLock(other, MAX_CYCLE_MS, () => Promise.resolve("second"));
      return { during };
    });
    expect(first).toEqual({ ran: true, value: { during: { ran: false } } });
    expect(await idleLimit()).toBe(`${String(IDLE_LIMIT_MS)}ms`);
  });
});
