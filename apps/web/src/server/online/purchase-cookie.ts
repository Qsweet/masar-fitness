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

/**
 * الوصول الذي يفتحه الطلب، والحساب الذي يمدّده بنهايته: المتوقعة قبل الدفع، والمكتوبة بعده. شراء رُبط بعد دفعه قد
 * يكون حسابه لصاحب البريد لا للمشتري، فلا يُعرض للمشتري منه شيء.
 */
function purchaseAccess(row: PurchaseRow, now: Date) {
  const alone = { access: digitalAccountFacts(row), renews: null };
  const { renewal, grantedAt } = row;
  if (!renewal?.account) return alone;
  const account = digitalAccountFacts(renewal.account);
  if (grantedAt === null) {
    const endsAt = renewedDigitalEnd(account, digitalFreezeMs(row.offer.accessDays), now);
    return { ...alone, renews: { endsAt, linked: false } };
  }
  const { expiresAt, freeze } = account;
  if (renewal.linkedAt?.getTime() !== grantedAt.getTime() || expiresAt === null) return alone;
  const endsAt = effectiveDigitalExpiry(expiresAt, freeze, now);
  return { access: account, renews: { endsAt, linked: true } };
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
