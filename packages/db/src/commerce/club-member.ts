/**
 * اشتراك صاحب الحساب كما يعرفه نادارو (القرار 219): من اشترك من مقر النادي لا اشتراك له في الموقع. الجواب
 * يُحفظ على صف العميل ويُعتمد يومًا واحدًا، فتعطل النظام دقائق لا يغيّر السعر بين العرض والدفع.
 */
import { comparePlainDates, formatPlainDate, plainDateInZone, type PlainDate } from "@masar/domain";
import type { Db } from "../client";
import { dateOrNull, hasActiveMembership } from "./membership-read";
import type { Tx } from "./transaction";

const TRUST_MS = 86_400_000;

export interface ClubMemberState {
  /** آخر يوم مشمول في اشتراك ساري الآن، أو null. */
  readonly until: PlainDate | null;
  readonly checkedAt: Date | null;
}

export async function readClubMember(
  client: Db | Tx,
  customerId: string,
  now: Date,
): Promise<ClubMemberState> {
  const row = await client.customer.findUnique({
    where: { id: customerId },
    select: {
      clubMemberUntil: true,
      clubMemberCheckedAt: true,
      club: { select: { timezone: true } },
    },
  });
  const checkedAt = row?.clubMemberCheckedAt ?? null;
  const until = dateOrNull(row?.clubMemberUntil ?? null);
  if (row === null || checkedAt === null || until === null) {
    return { until: null, checkedAt };
  }
  const fresh = now.getTime() - checkedAt.getTime() < TRUST_MS;
  const running = comparePlainDates(until, plainDateInZone(now, row.club.timezone)) >= 0;
  return { until: fresh && running ? until : null, checkedAt };
}

/** يحفظ جواب نادارو: تاريخ، أو null لمن ليس مشتركًا الآن. */
export async function recordClubMember(
  db: Db,
  customerId: string,
  until: PlainDate | null,
  now: Date,
): Promise<void> {
  await db.customer.update({
    where: { id: customerId },
    data: {
      clubMemberUntil: until === null ? null : new Date(formatPlainDate(until)),
      clubMemberCheckedAt: now,
    },
    select: { id: true },
  });
}

/** يستحق سعر المشتركين: اشتراك ساري في الموقع، أو اشتراك ساري أكده نادارو. لصاحب جلسة موثقة وحده. */
export async function earnsMemberPrice(
  client: Db | Tx,
  customerId: string,
  now: Date,
): Promise<boolean> {
  return (
    (await hasActiveMembership(client, customerId, now)) ||
    (await readClubMember(client, customerId, now)).until !== null
  );
}

/**
 * صف العميل لجوال أثبته برمز: مشترك المقر يدخل قبل أي طلب في الموقع. لا يُستدعى إلا بعد نجاح الرمز، والرمز
 * لا يصدر إلا لعميل مسجل أو مشترك يعرفه نادارو.
 */
export async function ensureVerifiedCustomer(
  db: Db,
  clubId: string,
  phoneE164: string,
): Promise<string> {
  const customer = await db.customer.upsert({
    where: { clubId_phoneE164: { clubId, phoneE164 } },
    create: { clubId, phoneE164 },
    update: {},
    select: { id: true },
  });
  return customer.id;
}
