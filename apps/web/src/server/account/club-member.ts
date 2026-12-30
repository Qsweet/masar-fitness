import "server-only";
import { readClubMember, recordClubMember } from "@masar/db";
import type { PlainDate } from "@masar/domain";
import { askClubMember } from "@/server/crm/member-link";
import { getDb } from "@/server/db";
import { logger } from "@/server/logger";
import type { AuthenticatedCustomer } from "./session";

/** جواب أحدث من هذا يُعتمد بلا سؤال جديد: تحديث الصفحة لا يضغط على نادارو. */
const RECHECK_MS = 600_000;

/**
 * يحدّث جواب نادارو لصاحب الجلسة الموثقة ويرجع آخر يوم في اشتراكه، أو null. تعذّر السؤال يُبقي الجواب السابق
 * في مهلته، ولا يوقف صفحة ولا شراء.
 */
export async function refreshClubMember(
  customer: Pick<AuthenticatedCustomer, "customerId" | "phoneE164">,
  now: Date = new Date(),
): Promise<PlainDate | null> {
  const { customerId, phoneE164 } = customer;
  const db = getDb();
  try {
    const state = await readClubMember(db, customerId, now);
    if (state.checkedAt !== null && now.getTime() - state.checkedAt.getTime() < RECHECK_MS) {
      return state.until;
    }
    const answer = await askClubMember(phoneE164);
    if (answer.kind === "unavailable") {
      return state.until;
    }
    await recordClubMember(db, customerId, answer.until, now);
    return answer.until;
  } catch (error) {
    logger.error("account.club_member_failed", { error });
    return null;
  }
}
