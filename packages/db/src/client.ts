import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "./generated/prisma/client";

export type Db = PrismaClient;

const DEFAULT_POOL_MAX = 20;
const CONNECTION_TIMEOUT_MS = 5_000;
const IDLE_TIMEOUT_MS = 30_000;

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
