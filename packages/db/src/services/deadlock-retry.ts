import type { Db } from "../client";
import { isRootClient, type Tx } from "../commerce/transaction";

const DEADLOCK = "40P01";
const MAX_TRIES = 3;

function isDeadlock(error: unknown): boolean {
  return error instanceof Error && error.message.includes(DEADLOCK);
}

/**
 * الحجز والإلغاء وإغلاق الحق قد تتشابك أقفالها حين يُعتمد حجز والإلغاء ينتظر الموعد (القرار 207). PostgreSQL
 * يتراجع عن إحداها كاملة، فإعادتها من أولها آمنة وترى ما اعتُمد. داخل معاملة أوسع لا يُعاد: تراجعها كلها.
 */
export async function retryOnDeadlock<T>(db: Db | Tx, work: () => Promise<T>): Promise<T> {
  const tries = isRootClient(db) ? MAX_TRIES : 1;
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await work();
    } catch (error) {
      if (attempt >= tries || !isDeadlock(error)) {
        throw error;
      }
    }
  }
}
