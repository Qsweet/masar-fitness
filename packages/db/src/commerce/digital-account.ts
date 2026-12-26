/**
 * حساب يلا ستارت بمدده المدفوعة (القرار 180): صف الاشتراك الأول هو الحساب، و`expires_at` فيه نهاية المدد كلها.
 * الحساب في `@masar/domain` (`enrollment-periods`)، والمحفّزات في الترحيل 20270106090100 تطابق النهاية بمجموع
 * ما كُتب، فلا يُعتمد ربط أو استرداد لم يغيّرها.
 */
import {
  digitalAccountStatus,
  digitalFreezeMs,
  effectiveDigitalExpiry,
  isDigitalEnrollmentActive,
  laterDigitalMs,
  remainingDigitalMs,
  unusedDigitalMs,
  type DigitalFreezeFacts,
  type DigitalPeriod,
  type OrderStatus,
} from "@masar/domain";
import type { Prisma } from "../generated/prisma/client";
import type { Tx } from "./transaction";

const PERIOD_SELECT = {
  orderId: true,
  grantedAt: true,
  freeze: true,
  periodRefund: { select: { removedMs: true, refundedAt: true } },
  offer: { select: { accessDays: true } },
  order: { select: { status: true } },
} as const satisfies Prisma.DigitalEnrollmentSelect;

/** طلبات الحساب المربوطة به، للاستعمال مع `DIGITAL_ACCOUNT_SELECT` أو داخل `include`. */
export const DIGITAL_RENEWALS_SELECT = {
  where: { linkedAt: { not: null } },
  select: { enrollment: { select: PERIOD_SELECT } },
} as const satisfies Prisma.DigitalEnrollment$renewalsArgs;

/** ما يلزم لحكم الوصول والمدد في قراءة واحدة. */
export const DIGITAL_ACCOUNT_SELECT = {
  ...PERIOD_SELECT,
  expiresAt: true,
  renewals: DIGITAL_RENEWALS_SELECT,
} as const satisfies Prisma.DigitalEnrollmentSelect;

type PeriodRow = Prisma.DigitalEnrollmentGetPayload<{ select: typeof PERIOD_SELECT }>;
/** صف الحساب كما يقرؤه `DIGITAL_ACCOUNT_SELECT`، أو أي قراءة أوسع منه. */
export type DigitalAccountRow = Prisma.DigitalEnrollmentGetPayload<{
  select: typeof DIGITAL_ACCOUNT_SELECT;
}>;

export interface DigitalAccountFacts {
  readonly grantedAt: Date | null;
  readonly expiresAt: Date | null;
  readonly orderStatus: OrderStatus;
  /** تجميد الحساب، أو تجميد سابق لطلب رُبط به: الرصيد مرة واحدة للحساب كله. */
  readonly freeze: DigitalFreezeFacts | null;
  readonly periods: readonly DigitalPeriod[];
}

function toPeriod(row: PeriodRow): DigitalPeriod[] {
  if (row.grantedAt === null) return [];
  const { periodRefund } = row;
  return [
    {
      orderId: row.orderId,
      grantedAt: row.grantedAt,
      accessMs: digitalFreezeMs(row.offer.accessDays),
      freeze: row.freeze,
      refund: periodRefund && {
        at: periodRefund.refundedAt,
        removedMs: Number(periodRefund.removedMs),
      },
    },
  ];
}

export function digitalAccountFacts(row: DigitalAccountRow): DigitalAccountFacts {
  const renewals = row.renewals.map(({ enrollment }) => enrollment);
  return {
    grantedAt: row.grantedAt,
    expiresAt: row.expiresAt,
    orderStatus: digitalAccountStatus(
      row.order.status,
      renewals.map(({ order }) => order.status),
    ),
    freeze: row.freeze ?? renewals.find(({ freeze }) => freeze !== null)?.freeze ?? null,
    periods: [row, ...renewals].flatMap(toPeriod),
  };
}

/**
 * وصول مدفوع بهذا الطلب وحده: الحساب المجدَّد يبقى مفتوحًا بمدة طلب آخر بعد استرداد هذا. `endsAt` نهاية مدة
 * الطلب، وبعدها مدد الطلبات التي تلته.
 */
export function digitalOrderAccess(
  account: DigitalAccountFacts,
  order: { readonly orderId: string; readonly status: OrderStatus },
  now: Date,
): { readonly open: boolean; readonly endsAt: Date | null } {
  const { expiresAt, freeze, periods } = account;
  if (expiresAt === null) return { open: false, endsAt: null };
  const remaining = remainingDigitalMs({ expiresAt, freeze }, now);
  const unused = unusedDigitalMs(periods, order.orderId, remaining, now);
  const end = effectiveDigitalExpiry(expiresAt, freeze, now).getTime();
  return {
    open: isDigitalEnrollmentActive({ ...account, orderStatus: order.status }, now) && unused > 0,
    endsAt: new Date(end - laterDigitalMs(periods, order.orderId, now)),
  };
}

/**
 * يقفل صفوف الاشتراكات بترتيب ثابت، فمن يحتاج أكثر من صف (دفع تجديد، ربط، استرداد) لا يتشابك مع غيره.
 * `NO KEY`: إصدار رابط دخول يحتاج الصف بمفتاحه الأجنبي أثناءه.
 */
export async function lockDigitalEnrollments(tx: Tx, orderIds: readonly string[]): Promise<void> {
  await tx.$queryRaw`
    SELECT order_id::text AS id FROM digital_enrollments WHERE order_id = ANY(${[...orderIds]}::uuid[])
    ORDER BY order_id FOR NO KEY UPDATE`;
}

/** الحساب الذي رُبط به الطلب، أو الطلب نفسه. */
export async function digitalAccountId(
  tx: Pick<Tx, "digitalRenewal">,
  orderId: string,
): Promise<string> {
  const link = await tx.digitalRenewal.findUnique({ where: { orderId } });
  return link?.linkedAt ? (link.accountOrderId ?? orderId) : orderId;
}

/** الحساب مقفولًا بعد قفل الطلب، ولو رُبط الطلب به أثناء الانتظار. */
export async function lockDigitalAccount(tx: Tx, orderId: string): Promise<string> {
  const before = await digitalAccountId(tx, orderId);
  await lockDigitalEnrollments(tx, [orderId, before]);
  const account = await digitalAccountId(tx, orderId);
  if (account !== before) await lockDigitalEnrollments(tx, [account]);
  return account;
}

export async function readDigitalAccount(tx: Tx, orderId: string): Promise<DigitalAccountFacts> {
  return digitalAccountFacts(
    await tx.digitalEnrollment.findUniqueOrThrow({
      where: { orderId },
      select: DIGITAL_ACCOUNT_SELECT,
    }),
  );
}
