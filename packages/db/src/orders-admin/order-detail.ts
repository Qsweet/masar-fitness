/**
 * تفصيل الطلب في اللوحة (ADMIN_A2_SALES §6.2): من اللقطة المختومة فقط، بلا join على الكتالوج، ومعه
 * اشتراكه ومحاولات دفعه وحوادثه ودفعته اليدوية وخطه الزمني من سجل التدقيق. قراءة فقط، والجوال مقنَّع.
 */
import {
  isLiveAttempt,
  money,
  type AttemptStatus,
  type Money,
  type RefundStatus,
} from "@masar/domain";
import type { Db } from "../client";
import {
  DIGITAL_ACCOUNT_SELECT,
  digitalAccountFacts,
  digitalOrderAccess,
} from "../commerce/digital-account";
import { MEMBERSHIP_RECORD_SELECT } from "../commerce/membership-read";
import { ORDER_VIEW_INCLUDE, toOrderView, type OrderView } from "../commerce/read-order";
import type { Prisma } from "../generated/prisma/client";
import { loadOrderMessages, type OrderMessageView } from "../messaging/read-messages";
import type { AuditRow } from "../staff/read-audit";
import { ADMIN_VISIBLE_PHONE_DIGITS } from "./list-orders";
import { toAdminMembership, type AdminMembershipView } from "./membership-view";
import { toManualPaymentView, type ManualPaymentView } from "./manual-payment-view";

export interface OrderPaymentView {
  readonly provider: string;
  readonly providerPaymentId: string;
  readonly amount: Money;
  readonly paidAt: Date;
}

export interface OrderAttemptView {
  readonly id: string;
  readonly provider: string;
  readonly method: string | null;
  readonly status: AttemptStatus;
  /** حيّة بتعريف `isLiveAttempt`: تمنع الإلغاء والدفع اليدوي. */
  readonly live: boolean;
  readonly amount: Money;
  readonly createdAt: Date;
  readonly endedAt: Date | null;
  readonly settlementResult: string | null;
  readonly failureReason: string | null;
}

export interface OrderIncidentView {
  readonly id: string;
  readonly kind: string;
  readonly openedAt: Date;
  readonly resolvedAt: Date | null;
  /** رمز النتيجة وملاحظتها كما حُفظا (`parseIncidentResolution`). */
  readonly resolution: string | null;
  /** `staff:<uuid>`. */
  readonly resolvedBy: string | null;
}

export interface OrderRefundView {
  readonly id: string;
  readonly amount: Money;
  readonly status: RefundStatus;
  readonly requestedAt: Date;
}

/** وصول يلا ستارت المدفوع بهذا الطلب وحده (القرار 180). */
export interface OrderDigitalAccess {
  readonly open: boolean;
  /** نهاية مدة هذا الطلب مع رصيد التجميد؛ null لما لم يُمنح. تليها في الحساب المجدَّد مدد الطلبات بعده. */
  readonly endsAt: Date | null;
}

/** موافقة شراء النادي كما خُتمت على الطلب (القرار 161). */
export interface OrderAgreementView {
  readonly acceptedAt: Date;
  readonly termsVersion: string;
  readonly returnsVersion: string;
}

/** توقيع العقد على الطلب (القرار 183)؛ نصه في صفحته (`findOrderContract`). */
export interface OrderSignatureView {
  readonly signerName: string;
  readonly signedAt: Date;
}

export interface OrderDetail {
  readonly order: OrderView;
  readonly customerId: string;
  /** null حين لم تكن الموافقة مطلوبة، وللطلبات السابقة للقرار 161. */
  readonly agreement: OrderAgreementView | null;
  /** null: أُنشئ الطلب والعقد غير منشور. */
  readonly contract: OrderSignatureView | null;
  readonly payment: OrderPaymentView | null;
  readonly cancelledAt: Date | null;
  readonly membership: AdminMembershipView | null;
  /** null لطلب بلا اشتراك رقمي. */
  readonly digital: OrderDigitalAccess | null;
  readonly attempts: readonly OrderAttemptView[];
  readonly incidents: readonly OrderIncidentView[];
  readonly manualPayment: ManualPaymentView | null;
  readonly refunds: readonly OrderRefundView[];
  /** إيصال الدفع ورسالة الدخول إلى يلا ستارت. فارغة لطلب بلا رسالة. */
  readonly messages: readonly OrderMessageView[];
  /** أحداث الطلب واشتراكه ومحاولاته ودفعته اليدوية، الأقدم أولًا. */
  readonly timeline: readonly AuditRow[];
}

const DETAIL_INCLUDE = {
  ...ORDER_VIEW_INCLUDE,
  memberships: { select: { id: true } },
  // حالة اشتراك الطلب تتوقف على بقية اشتراكات عميله
  customer: {
    select: {
      memberships: {
        select: { ...MEMBERSHIP_RECORD_SELECT, orderId: true, carriedDays: true },
      },
    },
  },
  paymentAttempts: { orderBy: [{ createdAt: "asc" }, { id: "asc" }] },
  paymentIncidents: { orderBy: [{ openedAt: "asc" }, { id: "asc" }] },
  manualPayment: true,
  contract: { select: { signerName: true, signedAt: true } },
  digitalEnrollment: {
    select: {
      ...DIGITAL_ACCOUNT_SELECT,
      renewal: { select: { linkedAt: true, account: { select: DIGITAL_ACCOUNT_SELECT } } },
    },
  },
  refunds: { orderBy: [{ requestedAt: "asc" }, { id: "asc" }] },
} as const satisfies Prisma.OrderInclude;

type DetailRow = Prisma.OrderGetPayload<{ include: typeof DETAIL_INCLUDE }>;

function toPayment(row: DetailRow): OrderPaymentView | null {
  const { paidAt, paidProvider, paidProviderPaymentId, paidAmountMinor } = row;
  if (paidAt === null || paidProvider === null || paidProviderPaymentId === null) {
    return null;
  }
  return {
    provider: paidProvider,
    providerPaymentId: paidProviderPaymentId,
    amount: money(paidAmountMinor ?? row.totalMinor, row.paidCurrency ?? row.currency),
    paidAt,
  };
}

function toAgreement(row: DetailRow): OrderAgreementView | null {
  const { termsAcceptedAt, termsVersion, returnsVersion } = row;
  if (termsAcceptedAt === null || termsVersion === null || returnsVersion === null) {
    return null;
  }
  return { acceptedAt: termsAcceptedAt, termsVersion, returnsVersion };
}

function toMembership(row: DetailRow, now: Date): AdminMembershipView | null {
  const all = row.customer.memberships;
  const own = all.find((item) => item.orderId === row.id);
  const openReversals = row.paymentIncidents.filter(
    ({ kind, resolvedAt }) => kind === "provider_reversed" && resolvedAt === null,
  );
  return own === undefined
    ? null
    : toAdminMembership(own, all, row.club.timezone, now, openReversals.length > 1);
}

function toDigitalAccess(row: DetailRow, now: Date): OrderDigitalAccess | null {
  const enrollment = row.digitalEnrollment;
  if (enrollment === null) {
    return null;
  }
  const { renewal } = enrollment;
  const account = renewal?.linkedAt ? (renewal.account ?? enrollment) : enrollment;
  return digitalOrderAccess(
    digitalAccountFacts(account),
    { orderId: row.id, status: row.status },
    now,
  );
}

function toAttempt(attempt: DetailRow["paymentAttempts"][number]): OrderAttemptView {
  return {
    id: attempt.id,
    provider: attempt.provider,
    method: attempt.method,
    status: attempt.status,
    live: isLiveAttempt(attempt.status, attempt.settledAt !== null),
    amount: money(attempt.amountMinor, attempt.currency),
    createdAt: attempt.createdAt,
    endedAt: attempt.endedAt,
    settlementResult: attempt.settlementResult,
    failureReason: attempt.failureReason,
  };
}

function isRecord(value: unknown): value is Readonly<Record<string, unknown>> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** الخط الزمني: الفهرس `(entity_type, entity_id, created_at)` يخدم كل كيان. */
async function loadTimeline(db: Db, row: DetailRow): Promise<AuditRow[]> {
  const entities: Prisma.AuditLogWhereInput[] = [
    { entityType: "order", entityId: row.id },
    ...row.memberships.map((item) => ({ entityType: "membership", entityId: item.id })),
    ...row.paymentAttempts.map((item) => ({ entityType: "payment_attempt", entityId: item.id })),
    ...(row.manualPayment === null
      ? []
      : [{ entityType: "manual_payment", entityId: row.manualPayment.id }]),
  ];
  const rows = await db.auditLog.findMany({
    where: { clubId: row.clubId, OR: entities },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
  });
  return rows.map((entry) => ({ ...entry, data: isRecord(entry.data) ? entry.data : {} }));
}

/** الطلب بمعرّفه داخل نادي الموظف، أو undefined (معرّف من نادٍ آخر لا يُرى). */
export async function getOrderDetail(
  db: Db,
  clubId: string,
  orderId: string,
  now: Date,
): Promise<OrderDetail | undefined> {
  const row = await db.order.findFirst({ where: { id: orderId, clubId }, include: DETAIL_INCLUDE });
  if (row === null) {
    return undefined;
  }
  const [messages, timeline] = await Promise.all([
    loadOrderMessages(db, row.id),
    loadTimeline(db, row),
  ]);
  return {
    order: toOrderView(row, now, ADMIN_VISIBLE_PHONE_DIGITS),
    customerId: row.customerId,
    agreement: toAgreement(row),
    contract: row.contract,
    payment: toPayment(row),
    cancelledAt: row.cancelledAt,
    membership: toMembership(row, now),
    digital: toDigitalAccess(row, now),
    attempts: row.paymentAttempts.map(toAttempt),
    incidents: row.paymentIncidents.map((incident) => ({
      id: incident.id,
      kind: incident.kind,
      openedAt: incident.openedAt,
      resolvedAt: incident.resolvedAt,
      resolution: incident.resolution,
      resolvedBy: incident.resolvedBy,
    })),
    manualPayment: row.manualPayment === null ? null : toManualPaymentView(row.manualPayment),
    refunds: row.refunds.map((refund) => ({
      id: refund.id,
      amount: money(refund.amountMinor, row.currency),
      status: refund.status,
      requestedAt: refund.requestedAt,
    })),
    messages,
    timeline,
  };
}
