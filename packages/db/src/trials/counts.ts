import { DIGITAL_ENROLLMENT_ACTIVE_ORDER_STATUSES } from "@masar/domain";
import type { Db } from "../client";

/** أعداد التجارب للوحة: أعداد وحدها، بلا بريد ولا بيانات صحية. */
export interface TrialCounts {
  readonly started: number;
  /** لم تنتهِ مدتها ولم يشترك صاحبها. */
  readonly active: number;
  /** أنهى تمرينًا واحدًا على الأقل. من حذف بياناته لا يُعد. */
  readonly trained: number;
  /** اشترك بالبريد نفسه بعد أن بدأ التجربة، واشتراكه غير مسترد كاملًا. */
  readonly converted: number;
  /** رسائل توقفت وتحتاج مراجعة. */
  readonly heldMails: number;
}

const NONE: TrialCounts = { started: 0, active: 0, trained: 0, converted: 0, heldMails: 0 };

export async function countDigitalTrials(db: Db, clubId: string, now: Date): Promise<TrialCounts> {
  const statuses = [...DIGITAL_ENROLLMENT_ACTIVE_ORDER_STATUSES];
  const rows = await db.$queryRaw<TrialCounts[]>`
    SELECT count(*)::int AS started,
      count(*) FILTER (WHERE t.expires_at > ${now} AND NOT bought.yes)::int AS active,
      count(*) FILTER (WHERE t.first_completed_at IS NOT NULL)::int AS trained,
      count(*) FILTER (WHERE bought.yes)::int AS converted,
      count(*) FILTER (WHERE EXISTS (SELECT 1 FROM digital_trial_mails m
        WHERE m.trial_id = t.id AND m.state = 'review'))::int AS "heldMails"
    FROM digital_trials t
      CROSS JOIN LATERAL (SELECT EXISTS (SELECT 1 FROM digital_enrollments e
        JOIN orders o ON o.id = e.order_id
        WHERE e.email = t.email AND e.granted_at > t.started_at
          AND o.status::text = ANY(${statuses})) AS yes) bought
      JOIN product_versions v ON v.id = t.version_id
      JOIN products p ON p.id = v.product_id
    WHERE p.club_id = ${clubId}::uuid`;
  return rows[0] ?? NONE;
}
