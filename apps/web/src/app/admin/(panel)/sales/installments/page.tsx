import {
  getInstallmentSettings,
  installmentTotals,
  PLAN_DESK_VIEWS,
  type InstallmentTotals,
} from "@masar/db";
import { hasPermission } from "@masar/domain";
import type { Metadata } from "next";
import type { DeskText } from "@/components/admin/sales/plan-desk-parts";
import { PlanDeskTable } from "@/components/admin/sales/plan-desk-table";
import { TableCard } from "@/components/admin/ui/data-table";
import {
  Alert,
  ButtonLink,
  buttonClass,
  EmptyState,
  PageHeader,
  Tabs,
} from "@/components/admin/ui/kit";
import { Pagination } from "@/components/admin/ui/pagination";
import { MoneyStat, Stat, StatGrid } from "@/components/admin/ui/stats";
import { ToolbarSearch, toolbarStyles } from "@/components/admin/ui/toolbar";
import { ADMIN_ROUTES } from "@/config/admin";
import { getAdminDictionary } from "@/i18n/admin";
import { fill } from "@/i18n/fill";
import { formatNumber } from "@/i18n/format";
import { requireStaff } from "@/server/admin/guard";
import {
  loadPlans,
  parsePlansQuery,
  PLANS_PAGE_SIZE,
  plansHref,
  type PlansFilter,
} from "@/server/admin/sales/installment-desk";
import { getDb } from "@/server/db";

const SEARCH_LENGTH = 60;

export function generateMetadata(): Metadata {
  return { title: getAdminDictionary().sales.installmentDesk.title };
}

interface TotalsProps {
  readonly totals: InstallmentTotals;
  readonly text: DeskText;
}

function Totals({ totals, text }: TotalsProps) {
  const { stats } = text;
  const parts = (count: number) => fill(stats.count, { count: formatNumber(count) });
  return (
    <StatGrid label={text.statsLabel}>
      <MoneyStat
        label={stats.overdue}
        value={totals.overdue}
        hint={parts(totals.overdueCount)}
        href={plansHref({ view: "attention", search: null, page: 1 })}
      />
      <MoneyStat label={stats.dueSoon} value={totals.dueSoon} hint={parts(totals.dueSoonCount)} />
      <MoneyStat
        label={stats.remaining}
        value={totals.remaining}
        hint={fill(stats.remainingHint, { count: formatNumber(totals.running) })}
      />
      <Stat
        label={stats.suspended}
        value={formatNumber(totals.suspended)}
        hint={stats.suspendedHint}
      />
    </StatGrid>
  );
}

function PlansSearch({ filter, text }: { readonly filter: PlansFilter; readonly text: DeskText }) {
  const { search } = text;
  return (
    <form
      method="get"
      action={ADMIN_ROUTES.installments}
      className={toolbarStyles.form}
      aria-label={search.legend}
    >
      <ToolbarSearch
        id="plans-search"
        name="q"
        label={search.label}
        defaultValue={filter.search ?? ""}
        placeholder={search.placeholder}
        autoComplete="off"
        maxLength={SEARCH_LENGTH}
        data-admin-search=""
      />
      <div className={toolbarStyles.actions}>
        {filter.search === null ? null : (
          <ButtonLink href={ADMIN_ROUTES.installments} variant="ghost" size="small">
            {search.clear}
          </ButtonLink>
        )}
        <button type="submit" className={buttonClass({ size: "small" })}>
          {search.submit}
        </button>
      </div>
    </form>
  );
}

interface PagerProps {
  readonly filter: PlansFilter;
  readonly text: DeskText;
  readonly shown: number;
  readonly total: number;
}

function PlansPagination({ filter, text, shown, total }: PagerProps) {
  const from = shown === 0 ? 0 : (filter.page - 1) * PLANS_PAGE_SIZE + 1;
  const href = (page: number) => plansHref({ ...filter, page });
  const hasMore = filter.page * PLANS_PAGE_SIZE < total;
  return (
    <Pagination
      label={text.pagination}
      range={fill(text.range, {
        from: formatNumber(from),
        to: formatNumber(shown === 0 ? 0 : from + shown - 1),
        total: formatNumber(total),
      })}
      previous={{ label: text.newer, href: filter.page > 1 ? href(filter.page - 1) : null }}
      next={{ label: text.older, href: hasMore ? href(filter.page + 1) : null }}
    />
  );
}

function PlansEmpty({ filter, text }: { readonly filter: PlansFilter; readonly text: DeskText }) {
  const { empty } = text;
  const calm = filter.view === "attention" ? empty.attention : empty.other;
  const { title, lead } = filter.search === null ? calm : empty.search;
  return <EmptyState icon="card" title={title} description={lead} />;
}

/** التقسيط (القرار 220): الأرقام أولًا، ثم من يحتاج متابعة، ثم كل الخطط. الشروط في صفحتها. */
export default async function InstallmentsPage(props: PageProps<"/admin/sales/installments">) {
  const { staff } = await requireStaff("orders.read");
  const filter = parsePlansQuery(await props.searchParams);
  const now = new Date();
  const [{ plans, total, counts }, totals, { enabled }] = await Promise.all([
    loadPlans(staff.clubId, filter, now),
    installmentTotals(getDb(), staff.clubId, now),
    getInstallmentSettings(getDb(), staff.clubId),
  ]);
  const text = getAdminDictionary().sales.installmentDesk;
  return (
    <>
      <PageHeader title={text.title} description={text.lead}>
        {hasPermission(staff.role, "sales.settings") ? (
          <ButtonLink href={ADMIN_ROUTES.installmentSettings}>{text.settings}</ButtonLink>
        ) : null}
      </PageHeader>
      {enabled ? null : <Alert tone="info">{text.closed}</Alert>}
      <Totals totals={totals} text={text} />
      <Tabs
        label={text.viewsLabel}
        current={filter.view}
        tabs={PLAN_DESK_VIEWS.map((view) => ({
          id: view,
          label: text.views[view],
          href: plansHref({ ...filter, view, page: 1 }),
          count: formatNumber(counts[view]),
        }))}
      />
      <TableCard
        toolbar={<PlansSearch filter={filter} text={text} />}
        footer={
          total === 0 ? undefined : (
            <PlansPagination filter={filter} text={text} shown={plans.length} total={total} />
          )
        }
      >
        {plans.length === 0 ? (
          <PlansEmpty filter={filter} text={text} />
        ) : (
          <PlanDeskTable plans={plans} text={text} />
        )}
      </TableCard>
    </>
  );
}
