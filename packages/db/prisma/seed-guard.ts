import type { Db } from "../src/client";

/** العضو التجريبي الوحيد (seed-demo-member.ts). deploy/db-check.mjs يستثني الرقم نفسه. */
export const DEMO_PHONE_E164 = "+966550123456";
const OVERRIDE = "SEED_DEMO_DATA_ON_A_SERVER_I_CONFIRM_IS_NOT_PRODUCTION";

/**
 * يرفض البذرة على قاعدة فيها عملاء (EA-035). الحارس هنا لا في الإقلاع وحده: تشغيل `pnpm seed:demo` يدويًا
 * داخل حاوية الموقع لا يمر بـstart.sh. المخرج الوحيد متغير الإقرار، لقواعد التطوير والاختبار والمعاينة.
 */
export async function assertDemoSeedAllowed(db: Db, env: NodeJS.ProcessEnv): Promise<void> {
  if (env[OVERRIDE] === "yes") return;
  const customer = await db.customer.findFirst({
    where: { phoneE164: { not: DEMO_PHONE_E164 } },
    select: { id: true },
  });
  if (customer === null) return;
  throw new Error(
    `Refusing to seed demo data: this database has customers. If it is a development or test database, set ${OVERRIDE}=yes. Never on production.`,
  );
}
