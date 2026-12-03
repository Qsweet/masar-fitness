import { maskSaudiMobile } from "@masar/domain";
import type { Metadata } from "next";
import Link from "next/link";
import { AbandonedOrderActions } from "@/components/admin/sales/abandoned-actions";
import { ButtonLink, EmptyState, PageHeader } from "@/components/admin/ui/kit";
import { ADMIN_ROUTES, orderPath } from "@/config/admin";
import { formatNumber } from "@/i18n/format";
import { requireStaff } from "@/server/admin/guard";
import { getDb } from "@/server/db";
import styles from "../../partners/partner-admin.module.css";

const LOOKBACK_DAYS = 14;
const MS_PER_DAY = 86_400_000;
const HALALA_PER_SAR = 100;
const VISIBLE_PHONE_DIGITS = 4;
const MAX_ROWS = 60;
const ISO_SLICE = 16;

export function generateMetadata(): Metadata {
  return { title: "السلال المتروكة والطلبات المعلّقة" };
}

interface AbandonedRow {
  readonly id: string;
  readonly reference: string;
  readonly customerName: string;
  readonly maskedPhone: string;
  readonly planTitle: string;
  readonly totalSar: number;
  readonly status: string;
  readonly createdAt: string;
  readonly reminded: boolean;
}

async function loadAbandonedOrders(clubId: string): Promise<readonly AbandonedRow[]> {
  const db = getDb();
  const since = new Date(Date.now() - LOOKBACK_DAYS * MS_PER_DAY);
  const orders = await db.order.findMany({
    where: {
      clubId,
      status: { in: ["pending_payment", "expired"] },
      createdAt: { gte: since },
    },
    orderBy: { createdAt: "desc" },
    take: MAX_ROWS,
    include: { items: { select: { nameAr: true }, take: 1 } },
  });
  if (orders.length === 0) {
    return [];
  }
  const remindedLogs = await db.auditLog.findMany({
    where: {
      clubId,
      entityType: "order",
      entityId: { in: orders.map((o) => o.id) },
      action: { in: ["order.recovery_reminded", "order.recovery_phone_revealed"] },
    },
    select: { entityId: true },
  });
  const remindedSet = new Set(remindedLogs.map((l) => l.entityId));
  return orders.map((order) => ({
    id: order.id,
    reference: order.reference,
    customerName: order.customerName,
    maskedPhone: maskSaudiMobile(order.customerPhoneE164, VISIBLE_PHONE_DIGITS),
    planTitle: order.items[0]?.nameAr ?? "باقة عضوية",
    totalSar: Math.round(order.totalMinor / HALALA_PER_SAR),
    status: order.status === "pending_payment" ? "بانتظار الدفع" : "انتهت المهلة",
    createdAt: order.createdAt.toISOString().slice(0, ISO_SLICE).replace("T", " "),
    reminded: remindedSet.has(order.id),
  }));
}

function AbandonedKpis({ rows }: { readonly rows: readonly AbandonedRow[] }) {
  const totalValue = rows.reduce((sum, r) => sum + r.totalSar, 0);
  const remindedCount = rows.filter((r) => r.reminded).length;
  const awaitingCount = rows.length - remindedCount;
  return (
    <dl className={styles.kpiRow}>
      <div className={styles.kpi}>
        <dt>السلال والطلبات المتروكة (14 يومًا)</dt>
        <dd>{formatNumber(rows.length)}</dd>
      </div>
      <div className={styles.kpi}>
        <dt>قيمة المبيعات القابلة للاسترداد</dt>
        <dd>{`${formatNumber(totalValue)} ر.س`}</dd>
      </div>
      <div className={styles.kpi}>
        <dt>بانتظار المتابعة</dt>
        <dd>{formatNumber(awaitingCount)}</dd>
      </div>
      <div className={styles.kpi}>
        <dt>تمت متابعتهم</dt>
        <dd>{formatNumber(remindedCount)}</dd>
      </div>
    </dl>
  );
}

function AbandonedTable({ rows }: { readonly rows: readonly AbandonedRow[] }) {
  return (
    <section className={styles.panel}>
      <table className={styles.table}>
        <thead>
          <tr>
            <th>المرجع</th>
            <th>العميل</th>
            <th>الجوال</th>
            <th>الباقة</th>
            <th>القيمة</th>
            <th>الحالة</th>
            <th>الاسترداد</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id}>
              <td dir="ltr">
                <Link href={orderPath(row.id)}>{row.reference}</Link>
              </td>
              <td>{row.customerName}</td>
              <td dir="ltr">{row.maskedPhone}</td>
              <td>{row.planTitle}</td>
              <td dir="ltr">{`${formatNumber(row.totalSar)} SAR`}</td>
              <td>
                <span className={row.reminded ? styles.badgeLive : styles.badgePaused}>
                  {row.status} · {row.reminded ? "تمت المتابعة" : "جديد"}
                </span>
              </td>
              <td>
                <AbandonedOrderActions orderId={row.id} reminded={row.reminded} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

/** لوحة استرداد السلال المتروكة والطلبات المعلّقة (`/admin/sales/abandoned`). */
export default async function AbandonedOrdersPage() {
  const { staff } = await requireStaff("orders.read");
  const rows = await loadAbandonedOrders(staff.clubId);

  return (
    <div className={styles.page}>
      <PageHeader
        title="السلال المتروكة والطلبات المعلّقة"
        description="تابع العملاء الذين أدخلوا بياناتهم وغادروا قبل إتمام الدفع، وأرسل لهم رابط استكمال الاشتراك بضغطة زر (كل كشف لرقم جوال يُوثَّق آليًا في سجل التدقيق وفق PDPL)."
      >
        <ButtonLink href={ADMIN_ROUTES.orders} variant="secondary">
          كل الطلبات
        </ButtonLink>
      </PageHeader>
      <AbandonedKpis rows={rows} />
      {rows.length === 0 ? (
        <EmptyState
          icon="orders"
          title="لا توجد سلال متروكة حاليًا"
          description="جميع الطلبات الحديثة إما مدفوعة أو أقدم من 14 يومًا."
        />
      ) : (
        <AbandonedTable rows={rows} />
      )}
    </div>
  );
}
