import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "./generated/prisma/client";

export type Db = PrismaClient;

const DEFAULT_POOL_MAX = 20;
const CONNECTION_TIMEOUT_MS = 5_000;
const IDLE_TIMEOUT_MS = 30_000;
/**
 * سقف الجملة الواحدة وسقف خمول معاملة مفتوحة (EA-081): يحرران اتصالًا وأقفالًا علقت. يسريان على كل من يستعمل
 * `createDb`: التطبيق والعمال والسكربتات، لا على الترحيل (`prisma migrate`). معاملات البيع (`TX_TIMEOUT_MS`) أقصر
 * منهما. **ما يُبقي معاملة خاملة أطول، أو جملته أطول، يُقطع عمله:** يرفع المهلة داخل معاملته بـ`set_config(…, true)`
 * كما في `withReconcileLock`، أو يقسّم جملته إلى دفعات.
 */
const STATEMENT_TIMEOUT_MS = 30_000;
const IDLE_IN_TRANSACTION_TIMEOUT_MS = 30_000;

function readPoolMax(): number {
  const raw = Number(process.env.DB_POOL_MAX);
  return Number.isInteger(raw) && raw > 0 ? raw : DEFAULT_POOL_MAX;
}

/** ينشئ عميل قاعدة البيانات بمجمع اتصالات مضبوط المهل والسعة. المستدعي يملك دورة حياته (`$disconnect`). */
export function createDb(connectionString: string): Db {
  return new PrismaClient({
    adapter: new PrismaPg({
      connectionString,
      max: readPoolMax(),
      connectionTimeoutMillis: CONNECTION_TIMEOUT_MS,
      idleTimeoutMillis: IDLE_TIMEOUT_MS,
      statement_timeout: STATEMENT_TIMEOUT_MS,
      idle_in_transaction_session_timeout: IDLE_IN_TRANSACTION_TIMEOUT_MS,
    }),
  });
}

/** فحص حياة خفيف: هل القاعدة تجيب؟ لا يرمي؛ يُستعمل في نقطة الصحة. */
export async function isDbReachable(db: Db): Promise<boolean> {
  try {
    await db.$queryRaw`SELECT 1`;
    return true;
  } catch {
    return false;
  }
}
