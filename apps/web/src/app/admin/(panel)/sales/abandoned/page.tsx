import { getSalesSettings } from "@masar/db";
import type { Metadata } from "next";
import { AbandonedTable } from "@/components/admin/sales/abandoned-table";
import { TableCard } from "@/components/admin/ui/data-table";
import { ButtonLink, EmptyState, PageHeader } from "@/components/admin/ui/kit";
import { MoneyStat, Stat, StatGrid } from "@/components/admin/ui/stats";
import { ADMIN_ROUTES } from "@/config/admin";
import { getAdminDictionary } from "@/i18n/admin";
import { fill } from "@/i18n/fill";
import { formatNumber } from "@/i18n/format";
import { requireStaff } from "@/server/admin/guard";
import {
  ABANDONED_LOOKBACK_DAYS,
  listAbandonedOrders,
  summarizeAbandoned,
} from "@/server/admin/sales/abandoned";
import { getDb } from "@/server/db";

export function generateMetadata(): Metadata {
  return { title: getAdminDictionary().sales.abandoned.title };
}

/**
 * السلال المتروكة: طلبات بدأها العميل ولم يدفعها في نافذة القائمة، ومتابعتها بتذكير آلي أو واتساب.
 * الأرقام من القائمة المعروضة نفسها، والجوال مقنَّع حتى يُكشف بإجراء مدقَّق.
 */
export default async function AbandonedOrdersPage() {
  const { staff } = await requireStaff("orders.read");
  const now = new Date();
  const [rows, club] = await Promise.all([
    listAbandonedOrders(staff.clubId, now),
    getSalesSettings(getDb(), staff.clubId),
  ]);
  const { sales } = getAdminDictionary();
  const text = sales.abandoned;
  const days = { days: formatNumber(ABANDONED_LOOKBACK_DAYS) };
  const summary = summarizeAbandoned(rows);
  return (
    <>
      <PageHeader title={text.title} description={fill(text.lead, days)}>
        <ButtonLink href={ADMIN_ROUTES.orders} variant="secondary">
          {text.allOrders}
        </ButtonLink>
      </PageHeader>
      <StatGrid label={text.statsLabel}>
        <Stat
          label={text.stats.count}
          value={formatNumber(summary.count)}
          hint={fill(text.stats.countHint, days)}
        />
        <MoneyStat label={text.stats.value} value={summary.total} hint={text.stats.valueHint} />
        <Stat
          label={text.stats.waiting}
          value={formatNumber(summary.waiting)}
          hint={text.stats.waitingHint}
        />
        <Stat
          label={text.stats.followed}
          value={formatNumber(summary.followedUp)}
          hint={text.stats.followedHint}
        />
      </StatGrid>
      <TableCard>
        {rows.length === 0 ? (
          <EmptyState
            icon="cart"
            title={text.empty.title}
            description={fill(text.empty.lead, days)}
          />
        ) : (
          <AbandonedTable rows={rows} sales={sales} now={now} timezone={club.timezone} />
        )}
      </TableCard>
    </>
  );
}
