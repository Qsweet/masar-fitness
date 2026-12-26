import "server-only";
import { DIGITAL_RENEWALS_SELECT, digitalAccountFacts } from "@masar/db";
import {
  currentDigitalPeriod,
  effectiveDigitalExpiry,
  laterDigitalMs,
  remainingDigitalMs,
} from "@masar/domain";

const PROGRAM_SELECT = {
  offer: { select: { content: true, accessDays: true } },
  item: { select: { nameAr: true } },
} as const;

/** صف الحساب مع برامج مدده كلها. */
export const ACCOUNT_INCLUDE = {
  ...PROGRAM_SELECT,
  order: { select: { reference: true, customerName: true, status: true } },
  freeze: true,
  periodRefund: { select: { removedMs: true, refundedAt: true } },
  renewals: {
    ...DIGITAL_RENEWALS_SELECT,
    select: {
      enrollment: {
        select: {
          ...DIGITAL_RENEWALS_SELECT.select.enrollment.select,
          ...PROGRAM_SELECT,
          order: { select: { reference: true, status: true } },
        },
      },
    },
  },
} as const;

type AccountFactsRow = Parameters<typeof digitalAccountFacts>[0];
interface ProgramRow {
  readonly orderId: string;
  readonly offer: { readonly content: unknown; readonly accessDays: number };
  readonly item: { readonly nameAr: string };
  readonly order: { readonly reference: string };
}
type AccountRow = Omit<AccountFactsRow, "renewals"> &
  ProgramRow & {
    readonly renewals: readonly {
      readonly enrollment: AccountFactsRow["renewals"][number]["enrollment"] & ProgramRow;
    }[];
  };

/**
 * الحساب كما تقرؤه الشاشات: الملف والقياسات والجاهزية والترطيب والتذاكر على `orderId` (الاشتراك الأول)،
 * والبرنامج وجلساته وجولاته على `programOrderId` (المدة الجارية، القرار 180). `order` رقم طلب المدة الجارية وحالة
 * الحساب كله.
 */
export function toAccountView<Row extends AccountRow>(row: Row, now: Date) {
  const facts = digitalAccountFacts({ ...row, renewals: [...row.renewals] });
  const { periods, freeze, expiresAt, orderStatus } = facts;
  const remaining = expiresAt === null ? 0 : remainingDigitalMs({ expiresAt, freeze }, now);
  const rows: readonly ProgramRow[] = [row, ...row.renewals.map(({ enrollment }) => enrollment)];
  const programOrderId = currentDigitalPeriod(periods, remaining, now)?.orderId ?? row.orderId;
  const current = rows.find(({ orderId }) => orderId === programOrderId) ?? row;
  return {
    ...row,
    freeze: row.freeze ?? freeze,
    order: { ...row.order, reference: current.order.reference, status: orderStatus },
    offer: current.offer,
    item: current.item,
    programOrderId,
    accountOrderIds: rows.map(({ orderId }) => orderId),
    periods,
    periodEndsAt:
      expiresAt &&
      new Date(
        effectiveDigitalExpiry(expiresAt, freeze, now).getTime() -
          laterDigitalMs(periods, programOrderId, now),
      ),
  };
}
