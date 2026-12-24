import type { Db } from "../client";

/**
 * تجديد كما كان يُخزَّن قبل القرار 143: مدفوع والسابق ساري، ومجدول بلا تواريخ. التجميد المؤقت يحجزه عند
 * التسوية، ثم يعود السابق ساريًا كما كان. المجمَّد قبل النداء يصير ساريًا بعده.
 */
export async function legacyRenewal<T>(db: Db, buy: () => Promise<T>): Promise<T> {
  await db.$executeRaw`UPDATE memberships SET status = 'frozen' WHERE status = 'active'`;
  const bought = await buy();
  await db.$executeRaw`UPDATE memberships SET status = 'active' WHERE status = 'frozen'`;
  return bought;
}
