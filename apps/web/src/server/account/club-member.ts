import "server-only";
import { readClubMember, recordClubMember } from "@masar/db";
import type { PlainDate } from "@masar/domain";
import { askClubMember } from "@/server/crm/member-link";
import { getDb } from "@/server/db";
import { logger } from "@/server/logger";
import type { AuthenticatedCustomer } from "./session";

/** جواب أحدث من هذا يُعتمد بلا سؤال جديد: تحديث الصفحة لا يضغط على نادارو. */
const RECHECK_MS = 600_000;
/** بعد تعذّر السؤال: لا ينتظر كل فتح للصفحة المهلة كاملة. */
const PAUSE_MS = 45_000;

/** `unknown`: تعذّر السؤال ولا جواب سابق صالح، فلا يُقال للعميل إنه غير مشترك. */
export type ClubMemberCheck =
  | { readonly kind: "member"; readonly until: PlainDate }
  | { readonly kind: "not_member" }
  | { readonly kind: "unknown" };

let pausedUntil = 0;

/** بعد نسيان آخر تعذّر، للاختبار. */
export function resetClubMemberPause(): void {
  pausedUntil = 0;
}

function known(until: PlainDate | null): ClubMemberCheck {
  return until === null ? { kind: "not_member" } : { kind: "member", until };
}

/**
 * يحدّث جواب نادارو لصاحب الجلسة الموثقة. تعذّر السؤال يُبقي الجواب السابق في مهلته، ولا يوقف صفحة ولا شراء.
 */
export async function refreshClubMember(
  customer: Pick<AuthenticatedCustomer, "customerId" | "phoneE164">,
  now: Date = new Date(),
): Promise<ClubMemberCheck> {
  const { customerId, phoneE164 } = customer;
  const db = getDb();
  try {
    const { until, checkedAt } = await readClubMember(db, customerId, now);
    if (checkedAt !== null && now.getTime() - checkedAt.getTime() < RECHECK_MS) {
      return known(until);
    }
    const answer = now.getTime() < pausedUntil ? null : await askClubMember(phoneE164);
    if (answer?.kind === "answered") {
      await recordClubMember(db, customerId, answer.until, now);
      return known(answer.until);
    }
    if (answer !== null) {
      pausedUntil = now.getTime() + PAUSE_MS;
    }
    return until === null ? { kind: "unknown" } : known(until);
  } catch (error) {
    logger.error("account.club_member_failed", { error });
    return { kind: "unknown" };
  }
}
