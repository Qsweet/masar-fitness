import {
  DIGITAL_ENROLLMENT_ACTIVE_ORDER_STATUSES,
  DIGITAL_FREEZE_DAYS,
  digitalFreezeMs,
} from "@masar/domain";
import type { Prisma } from "../generated/prisma/client";

const ENTITLED = { in: [...DIGITAL_ENROLLMENT_ACTIVE_ORDER_STATUSES] };

/** اشتراك قائم بذاته: ليس تجديدًا مربوطًا بحساب آخر (القرار 180). */
export const STANDALONE_ENROLLMENT = {
  NOT: { renewal: { is: { linkedAt: { not: null } } } },
} satisfies Prisma.DigitalEnrollmentWhereInput;

/** للحساب طلب مدفوع قائم: طلبه الأول أو أي تجديد رُبط به. */
export const PAID_ACCOUNT = {
  OR: [
    { order: { status: ENTITLED } },
    {
      renewals: {
        some: { linkedAt: { not: null }, enrollment: { order: { status: ENTITLED } } },
      },
    },
  ],
} satisfies Prisma.DigitalEnrollmentWhereInput;

/**
 * شرط الاشتراك الساري في `now`، مكافئ لـ`isDigitalEnrollmentActive` في `@masar/domain`: مُنح فعلًا، ولم تنتهِ
 * مدته، وطلبه في حالة مدفوعة. الطلب الرقمي ينتقل إلى `fulfilled` لحظة المنح، فالبحث عن `paid` وحدها لا يطابق
 * المفعَّلين، و`expiresAt = null` يعني «لم يُمنح بعد» لا «بلا نهاية».
 *
 * التجميد المفتوح لم يُضَف رصيده إلى `expires_at` بعد. يكفي مقارنة النهاية بـ(الآن − المدة المطلوبة): بعد انقضاء
 * المدة هذا هو الرصيد نفسه، وقبله الشرط محقق دائمًا كما يجب لأن التجميد لا يبدأ إلا قبل النهاية.
 *
 * الحساب المجدَّد صف واحد: نهايته تشمل مدده كلها، ويكفيه طلب واحد مدفوع منها. وصف التجديد نفسه لا يُعد اشتراكًا.
 */
export function activeDigitalEnrollmentWhere(now: Date) {
  return {
    grantedAt: { lte: now },
    ...STANDALONE_ENROLLMENT,
    AND: [
      {
        OR: [
          { expiresAt: { gt: now } },
          ...DIGITAL_FREEZE_DAYS.map((days) => ({
            expiresAt: { gt: new Date(now.getTime() - digitalFreezeMs(days)) },
            freeze: { is: { endedAt: null, requestedDays: days } },
          })),
        ],
      },
      PAID_ACCOUNT,
    ],
  } satisfies Prisma.DigitalEnrollmentWhereInput;
}
