/**
 * عدّادات حدود المحاولات في القاعدة (EA-008، EA-009): مشتركة بين كل عمليات الخادم وتصمد لإعادة
 * التشغيل. المفتاح (نطاق، بصمة)؛ البصمة يحسبها المستدعي بمفتاح سري، فلا يصل هنا جوال ولا بريد ولا عنوان.
 */
import type { Db } from "../client";
import type { Tx } from "../commerce/transaction";

/** أقصى ما يُحذف من النوافذ المنتهية مع كل نافذة جديدة: الحذف أسرع من الإضافة، والجملة تبقى قصيرة. */
const PURGE_BATCH = 20;

export interface RateLimitKey {
  readonly scope: string;
  /** بصمة HMAC-SHA256 ست عشرية (64 محرفًا). */
  readonly subjectHash: string;
}

export interface RateLimitWindow {
  readonly limit: number;
  readonly windowMs: number;
}

export interface RateLimitHit {
  /** ترتيب هذه المحاولة في نافذتها: يساوي الحد عند آخر محاولة مسموحة. */
  readonly hits: number;
  readonly windowEndsAt: Date;
}

/**
 * يسجّل محاولة إن بقيت ضمن الحد، وإلا يرجع `null` بلا عدّ. الزيادة والفحص جملة واحدة: صف المفتاح
 * يُقفل، وكل طلب متزامن يعيد تقييم الشرط على آخر نسخة منه، فلا يمر أكثر من الحد مهما تزامنت الطلبات.
 */
export async function consumeRateLimit(
  db: Db,
  key: RateLimitKey,
  rule: RateLimitWindow,
  now: Date,
): Promise<RateLimitHit | null> {
  const endsAt = new Date(now.getTime() + rule.windowMs);
  const rows = await db.$queryRaw<{ hits: number; window_ends_at: Date }[]>`
    INSERT INTO rate_limit_counters AS c (scope, subject_hash, hits, window_ends_at)
    VALUES (${key.scope}, ${key.subjectHash}, 1, ${endsAt})
    ON CONFLICT (scope, subject_hash) DO UPDATE SET
      hits = CASE WHEN c.window_ends_at <= ${now} THEN 1 ELSE c.hits + 1 END,
      window_ends_at = CASE WHEN c.window_ends_at <= ${now}
        THEN EXCLUDED.window_ends_at ELSE c.window_ends_at END
    WHERE c.window_ends_at <= ${now} OR c.hits < ${rule.limit}
    RETURNING hits, window_ends_at`;
  const row = rows[0];
  return row === undefined ? null : { hits: row.hits, windowEndsAt: row.window_ends_at };
}

/**
 * يرد محاولة محجوزة تبيّن أنها ناجحة، فيبقى العدّاد للفاشلة وحدها. مربوط بنافذة الحجز نفسها: رد متأخر
 * لا ينقص من نافذة جديدة.
 */
export async function releaseRateLimit(
  db: Db,
  key: RateLimitKey,
  windowEndsAt: Date,
): Promise<void> {
  await db.$executeRaw`
    UPDATE rate_limit_counters SET hits = hits - 1
    WHERE scope = ${key.scope} AND subject_hash = ${key.subjectHash}
      AND window_ends_at = ${windowEndsAt} AND hits > 0`;
}

/** يمحو عدّادات بعينها ونطاقات كاملة (فك قفل من اللوحة). يرجع عدد ما مُحي. */
export async function clearRateLimits(
  client: Db | Tx,
  keys: readonly RateLimitKey[],
  scopes: readonly string[] = [],
): Promise<number> {
  if (keys.length === 0 && scopes.length === 0) {
    return 0;
  }
  const cleared = await client.rateLimitCounter.deleteMany({
    where: {
      OR: [
        ...keys.map(({ scope, subjectHash }) => ({ scope, subjectHash })),
        { scope: { in: [...scopes] } },
      ],
    },
  });
  return cleared.count;
}

/** بصمات بلغت الحد في نافذة ما زالت حيّة: للعرض في اللوحة، بلا عدّ. */
export async function findExhaustedRateLimits(
  db: Db,
  scope: string,
  subjectHashes: readonly string[],
  limit: number,
  now: Date,
): Promise<ReadonlySet<string>> {
  const rows = await db.rateLimitCounter.findMany({
    where: {
      scope,
      subjectHash: { in: [...subjectHashes] },
      hits: { gte: limit },
      windowEndsAt: { gt: now },
    },
    select: { subjectHash: true },
  });
  return new Set(rows.map((row) => row.subjectHash));
}

/** هل بلغ أي عدّاد حيّ في هذا النطاق حدّه؟ `subjectHash` يحصره في صاحب واحد. */
export async function isRateLimitScopeExhausted(
  db: Db,
  probe: { readonly scope: string; readonly subjectHash?: string; readonly limit: number },
  now: Date,
): Promise<boolean> {
  const { limit, ...target } = probe;
  const row = await db.rateLimitCounter.findFirst({
    where: { ...target, hits: { gte: limit }, windowEndsAt: { gt: now } },
    select: { scope: true },
  });
  return row !== null;
}

/**
 * حذف محدود للنوافذ المنتهية. يُستدعى مع كل نافذة جديدة (لا مهمة مجدولة جديدة): كل إضافة تحذف حتى
 * `PURGE_BATCH`، فحجم الجدول محدود بالنوافذ الحيّة. `SKIP LOCKED`: لا ينتظر محاولة جارية ولا يعطّلها.
 * الاختيار في CTE مُجسَّد (`MATERIALIZED`) يجري مرة واحدة: داخل `IN` قد يعيده المخطِّط لكل صف فيتجاوز الحد (ENG-093).
 */
export async function purgeExpiredRateLimits(db: Db, now: Date): Promise<number> {
  return db.$executeRaw`
    WITH expired AS MATERIALIZED (
      SELECT scope, subject_hash FROM rate_limit_counters WHERE window_ends_at <= ${now}
      ORDER BY window_ends_at LIMIT ${PURGE_BATCH} FOR UPDATE SKIP LOCKED)
    DELETE FROM rate_limit_counters c USING expired
    WHERE c.scope = expired.scope AND c.subject_hash = expired.subject_hash`;
}
