import {
  DIGITAL_ENROLLMENT_ACTIVE_ORDER_STATUSES,
  DIGITAL_FREEZE_DAYS,
  digitalFreezeMs,
} from "@masar/domain";
import type { Prisma } from "../generated/prisma/client";

/**
 * شرط الاشتراك الساري في `now`، مكافئ لـ`isDigitalEnrollmentActive` في `@masar/domain`: مُنح فعلًا، ولم تنتهِ
 * مدته، وطلبه في حالة مدفوعة. الطلب الرقمي ينتقل إلى `fulfilled` لحظة المنح، فالبحث عن `paid` وحدها لا يطابق
 * المفعَّلين، و`expiresAt = null` يعني «لم يُمنح بعد» لا «بلا نهاية».
 *
 * التجميد المفتوح لم يُضَف رصيده إلى `expires_at` بعد. يكفي مقارنة النهاية بـ(الآن − المدة المطلوبة): بعد انقضاء
 * المدة هذا هو الرصيد نفسه، وقبله الشرط محقق دائمًا كما يجب لأن التجميد لا يبدأ إلا قبل النهاية.
 */
export function activeDigitalEnrollmentWhere(now: Date) {
  return {
    grantedAt: { lte: now },
    OR: [
      { expiresAt: { gt: now } },
      ...DIGITAL_FREEZE_DAYS.map((days) => ({
        expiresAt: { gt: new Date(now.getTime() - digitalFreezeMs(days)) },
        freeze: { is: { endedAt: null, requestedDays: days } },
      })),
    ],
    order: { status: { in: [...DIGITAL_ENROLLMENT_ACTIVE_ORDER_STATUSES] } },
  } satisfies Prisma.DigitalEnrollmentWhereInput;
}
