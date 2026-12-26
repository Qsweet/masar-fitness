import "server-only";
import {
  DIGITAL_ACCOUNT_SELECT,
  DIGITAL_RENEWALS_SELECT,
  digitalAccountFacts,
  type Prisma,
} from "@masar/db";
import { digitalFreezeMs, effectiveDigitalExpiry, renewedDigitalEnd } from "@masar/domain";
import { cookies } from "next/headers";
import { getDb } from "../db";
import { cookieOptions, purchaseCookieName, SESSION_SECONDS } from "./online-cookies";
import { openPurchase, sealPurchase } from "./purchase-proof";

export async function setPurchase(token: string) {
  const sealed = sealPurchase(token, new Date());
  (await cookies()).set(purchaseCookieName(), sealed, cookieOptions(SESSION_SECONDS));
}

async function purchaseProof() {
  return openPurchase((await cookies()).get(purchaseCookieName())?.value, new Date());
}

/** هل ختم الخادم كوكي الشراء في هذا المتصفح؟ شرط إصدار جلسة الحساب (EA-041). */
export async function purchaseCanEnter(): Promise<boolean> {
  return (await purchaseProof())?.canEnter === true;
}

const PURCHASE_INCLUDE = {
  order: true,
  item: true,
  freeze: true,
  periodRefund: { select: { removedMs: true, refundedAt: true } },
  offer: { select: { accessDays: true } },
  renewals: DIGITAL_RENEWALS_SELECT,
  renewal: { select: { linkedAt: true, account: { select: DIGITAL_ACCOUNT_SELECT } } },
} as const;

type PurchaseRow = Prisma.DigitalEnrollmentGetPayload<{ include: typeof PURCHASE_INCLUDE }>;

/** الوصول الذي يفتحه الطلب، والحساب الذي يمدّده بنهايته: المتوقعة قبل الدفع، والمكتوبة بعد الربط. */
function purchaseAccess(row: PurchaseRow, now: Date) {
  const own = digitalAccountFacts(row);
  const account = row.renewal?.account ? digitalAccountFacts(row.renewal.account) : null;
  if (account === null) return { access: own, renews: null };
  if (row.renewal?.linkedAt) {
    const { expiresAt, freeze } = account;
    const endsAt = expiresAt && effectiveDigitalExpiry(expiresAt, freeze, now);
    return { access: account, renews: endsAt && { endsAt, linked: true } };
  }
  const endsAt = renewedDigitalEnd(account, digitalFreezeMs(row.offer.accessDays), now);
  return { access: own, renews: row.grantedAt === null ? { endsAt, linked: false } : null };
}

/**
 * طلب كوكي الشراء، لعرض حالته ودفعه. لا يكفي وحده لإصدار جلسة: انظر `purchaseCanEnter`. `renews` null: شراء قائم
 * بذاته، أو بلا جلسة أثبتت البريد.
 */
export async function readPurchase() {
  const proof = await purchaseProof();
  if (proof === null) return null;
  const row = await getDb().digitalEnrollment.findFirst({
    where: { order: { publicToken: proof.token } },
    include: PURCHASE_INCLUDE,
  });
  return row && { ...row, ...purchaseAccess(row, new Date()) };
}
