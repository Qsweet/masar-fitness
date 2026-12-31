/**
 * خطط التقسيط كما يراها الموظف (القرار 220، الدفعة 4): ملخص المال، وقائمة تبدأ بمن يحتاج متابعة، وتفصيل خطة.
 * الخطة التي لم تُدفع دفعتها الأولى طلب معلّق كغيره، فلا تظهر هنا. القصّ هنا: الجوال الكامل لا يخرج من هذا الملف.
 */
import {
  addDays,
  formatPlainDate,
  INSTALLMENT_FREQUENCIES,
  maskSaudiMobile,
  money,
  plainDateInZone,
  planOutlook,
  type InstallmentFrequency,
  type InstallmentNotice,
  type Money,
  type PlainDate,
  type PlanOutlook,
} from "@masar/domain";
import type { Db } from "../client";
import { plainDateFromColumn } from "../commerce/load-customer";
import type { InstallmentPlanStatus, Prisma } from "../generated/prisma/client";
import { toPlanDay } from "./plan-day";

export const PLAN_DESK_VIEWS = ["attention", "running", "completed", "ended", "all"] as const;
export type PlanDeskView = (typeof PLAN_DESK_VIEWS)[number];

const VISIBLE_PHONE_DIGITS = 4;
const SOON_DAYS = 7;
const RUNNING = ["active", "suspended"] as const satisfies readonly InstallmentPlanStatus[];

export interface DeskInstallment {
  readonly sequence: number;
  readonly amount: Money;
  readonly dueOn: PlainDate;
  readonly paidAt: Date | null;
  readonly paidProvider: string | null;
  readonly manual: { readonly method: string; readonly externalReference: string } | null;
  readonly messages: readonly {
    readonly kind: InstallmentNotice;
    readonly state: string;
    readonly at: Date;
  }[];
}

export interface DeskPlan {
  readonly orderId: string;
  readonly reference: string;
  readonly customerId: string;
  readonly customerName: string;
  readonly maskedPhone: string;
  readonly planName: string;
  readonly frequency: InstallmentFrequency;
  readonly status: InstallmentPlanStatus;
  readonly total: Money;
  /** الدفعة الأولى وما سُدد من الأقساط. */
  readonly collected: Money;
  readonly remaining: Money;
  readonly firstPayment: Money;
  readonly activatedAt: Date;
  readonly endedAt: Date | null;
  readonly graceDays: number;
  readonly freezeDays: number;
  readonly signerName: string;
  readonly agreedAt: Date;
  readonly timeZone: string;
  readonly today: PlainDate;
  readonly orderCreatedAt: Date;
  readonly installments: readonly DeskInstallment[];
  /** أقدم قسط غير مسدد في خطة قائمة. */
  readonly next: DeskInstallment | null;
  /** null حين لا تكون الخطة قائمة. */
  readonly outlook: PlanOutlook | null;
  /** رسائل لم يتأكد وصولها. */
  readonly unconfirmedMessages: number;
}

const INCLUDE = {
  installments: {
    orderBy: { sequence: "asc" },
    include: { messages: { orderBy: { createdAt: "asc" } }, manual: true },
  },
  club: { select: { timezone: true } },
  order: { include: { items: { where: { position: 0 }, select: { nameAr: true } } } },
} as const satisfies Prisma.InstallmentPlanInclude;

type PlanRow = Prisma.InstallmentPlanGetPayload<{ include: typeof INCLUDE }>;
type Part = PlanRow["installments"][number];

function toInstallment(row: Part, currency: string): DeskInstallment[] {
  return row.dueOn === null
    ? []
    : [
        {
          sequence: row.sequence,
          amount: money(row.amountMinor, currency),
          dueOn: plainDateFromColumn(row.dueOn),
          paidAt: row.paidAt,
          paidProvider: row.paidProvider,
          manual: row.manual,
          messages: row.messages.map((message) => ({
            kind: message.kind as InstallmentNotice,
            state: message.state,
            at: message.sentAt ?? message.updatedAt,
          })),
        },
      ];
}

function outlookOf(row: PlanRow, now: Date): PlanOutlook | null {
  if (row.status !== "active" && row.status !== "suspended") {
    return null;
  }
  const unpaid = row.installments.filter((part) => part.paidAt === null);
  const sent = row.installments.flatMap(({ messages }) =>
    messages.filter(({ state }) => state === "sent"),
  );
  return planOutlook(toPlanDay({ ...row, timeZone: row.club.timezone }, unpaid, sent, now));
}

function toDeskPlan(row: PlanRow, now: Date): DeskPlan {
  const { order } = row;
  const { currency } = order;
  const installments = row.installments.flatMap((part) => toInstallment(part, currency));
  const firstPayment = order.firstPaymentMinor ?? order.totalMinor;
  const collected = row.installments.reduce(
    (sum, part) => (part.paidAt === null ? sum : sum + part.amountMinor),
    firstPayment,
  );
  const outlook = outlookOf(row, now);
  return {
    orderId: row.orderId,
    reference: order.reference,
    customerId: row.customerId,
    customerName: order.customerName,
    maskedPhone: maskSaudiMobile(order.customerPhoneE164, VISIBLE_PHONE_DIGITS),
    planName: order.items[0]?.nameAr ?? "",
    frequency: INSTALLMENT_FREQUENCIES.find((name) => name === row.frequency) ?? "monthly",
    status: row.status,
    total: money(order.totalMinor, currency),
    collected: money(collected, currency),
    remaining: money(order.totalMinor - collected, currency),
    firstPayment: money(firstPayment, currency),
    activatedAt: row.activatedAt ?? row.agreedAt,
    endedAt: row.endedAt,
    graceDays: row.graceDays,
    freezeDays: row.freezeDays,
    signerName: row.signerName,
    agreedAt: row.agreedAt,
    timeZone: row.club.timezone,
    today: plainDateInZone(now, row.club.timezone),
    orderCreatedAt: order.createdAt,
    installments,
    next: outlook === null ? null : (installments.find(({ paidAt }) => paidAt === null) ?? null),
    outlook,
    unconfirmedMessages: installments.reduce(
      (sum, { messages }) => sum + messages.filter(({ state }) => state === "review").length,
      0,
    ),
  };
}

/** يوم النادي كما يُقارن بعمود `date`. */
async function clubDay(db: Db, clubId: string, now: Date, days = 0): Promise<Date> {
  const { timezone } = await db.club.findUniqueOrThrow({
    where: { id: clubId },
    select: { timezone: true },
  });
  const day = addDays(plainDateInZone(now, timezone), days);
  return new Date(`${formatPlainDate(day)}T00:00:00.000Z`);
}

function viewFilter(view: PlanDeskView, today: Date): Prisma.InstallmentPlanWhereInput {
  switch (view) {
    case "attention":
      return {
        OR: [
          { status: "suspended" },
          { status: "active", installments: { some: { paidAt: null, dueOn: { lte: today } } } },
          {
            status: { in: [...RUNNING] },
            installments: { some: { messages: { some: { state: "review" } } } },
          },
        ],
      };
    case "running":
      return { status: { in: [...RUNNING] } };
    case "completed":
      return { status: "completed" };
    case "ended":
      return { status: { in: ["defaulted", "cancelled"] } };
    case "all":
      return {};
  }
}

export interface PlanDeskQuery {
  readonly clubId: string;
  readonly view: PlanDeskView;
  /** مرجع الطلب مطابقة تامة، أو جزء من الاسم. */
  readonly search?: string;
  /** تبدأ من 1. */
  readonly page: number;
  readonly pageSize: number;
  readonly now: Date;
}

export interface PlanDeskPage {
  readonly plans: readonly DeskPlan[];
  readonly total: number;
  readonly counts: Readonly<Record<PlanDeskView, number>>;
}

export async function listInstallmentPlans(db: Db, query: PlanDeskQuery): Promise<PlanDeskPage> {
  const { clubId, view, search, page, pageSize, now } = query;
  const today = await clubDay(db, clubId, now);
  const base: Prisma.InstallmentPlanWhereInput = {
    clubId,
    activatedAt: { not: null },
    ...(search === undefined
      ? {}
      : {
          order: {
            OR: [
              { reference: search.toUpperCase() },
              { customerName: { contains: search, mode: "insensitive" } },
            ],
          },
        }),
  };
  const [rows, ...counts] = await Promise.all([
    db.installmentPlan.findMany({
      where: { AND: [base, viewFilter(view, today)] },
      include: INCLUDE,
      // المجمَّد أولًا ثم الأحدث
      orderBy: [{ status: "desc" }, { activatedAt: "desc" }, { orderId: "asc" }],
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
    ...PLAN_DESK_VIEWS.map((name) =>
      db.installmentPlan.count({ where: { AND: [base, viewFilter(name, today)] } }),
    ),
  ]);
  const byView = Object.fromEntries(
    PLAN_DESK_VIEWS.map((name, index) => [name, counts[index] ?? 0]),
  ) as Record<PlanDeskView, number>;
  return { plans: rows.map((row) => toDeskPlan(row, now)), total: byView[view], counts: byView };
}

export async function getInstallmentDeskPlan(
  db: Db,
  clubId: string,
  orderId: string,
  now: Date,
): Promise<DeskPlan | null> {
  const row = await db.installmentPlan.findFirst({
    where: { orderId, clubId, activatedAt: { not: null } },
    include: INCLUDE,
  });
  return row === null ? null : toDeskPlan(row, now);
}

export interface InstallmentTotals {
  readonly running: number;
  /** ما بقي على الخطط القائمة. */
  readonly remaining: Money;
  /** ما يستحق خلال سبعة أيام من اليوم. */
  readonly dueSoon: Money;
  readonly dueSoonCount: number;
  /** أقساط حان موعدها ولم تُدفع. */
  readonly overdue: Money;
  readonly overdueCount: number;
  readonly suspended: number;
}

export async function installmentTotals(
  db: Db,
  clubId: string,
  now: Date,
): Promise<InstallmentTotals> {
  const [today, soon, club] = await Promise.all([
    clubDay(db, clubId, now),
    clubDay(db, clubId, now, SOON_DAYS),
    db.club.findUniqueOrThrow({ where: { id: clubId }, select: { currency: true } }),
  ]);
  const unpaid = (dueOn?: Prisma.DateTimeNullableFilter) =>
    db.installment.aggregate({
      where: {
        paidAt: null,
        plan: { clubId, status: { in: [...RUNNING] } },
        ...(dueOn === undefined ? {} : { dueOn }),
      },
      _sum: { amountMinor: true },
      _count: true,
    });
  const [all, next, late, running, suspended] = await Promise.all([
    unpaid(),
    unpaid({ gt: today, lte: soon }),
    unpaid({ lte: today }),
    db.installmentPlan.count({ where: { clubId, status: { in: [...RUNNING] } } }),
    db.installmentPlan.count({ where: { clubId, status: "suspended" } }),
  ]);
  const sum = (part: typeof all) => money(part._sum.amountMinor ?? 0, club.currency);
  return {
    running,
    suspended,
    remaining: sum(all),
    dueSoon: sum(next),
    dueSoonCount: next._count,
    overdue: sum(late),
    overdueCount: late._count,
  };
}
