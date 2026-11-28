/**
 * عرض الأصدقاء في بيانات المعاينة (القراران 118 و119) بدالة الترحيل نفسها `showcase_seed_friends`: مصدر
 * واحد لنصوصه وظهوره، ولا يُكرَّر بمفتاحه الثابت. قاعدة الاختبار تُفرَّغ قبل البذر فلا يبقى صف الترحيل.
 */
import type { Db } from "../src/client";

export async function ensureFriendsOffer(db: Db, clubId: string): Promise<void> {
  await db.$executeRaw`SELECT "showcase_seed_friends"(${clubId}::uuid)`;
}
