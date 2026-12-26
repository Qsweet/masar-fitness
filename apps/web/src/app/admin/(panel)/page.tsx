import { clubToday, hasPermission, parseRange } from "@masar/domain";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { EmpirePulseSection } from "@/components/admin/overview/empire-pulse";
import { OverviewHeader, RangeControl } from "@/components/admin/overview/header";
import { KpiCards, KpiStrip } from "@/components/admin/overview/kpis";
import { MessagesAlertSection } from "@/components/admin/overview/messages-alert";
import {
  BackupAlertSection,
  LaunchSection,
  LeadText,
  PeriodSections,
  SidePanels,
  Slot,
  type SectionProps,
} from "@/components/admin/overview/sections";
import { CardSkeleton, KpiSkeleton } from "@/components/admin/overview/skeleton";
import { staffHomePath } from "@/components/admin/shell/nav-model";
import { Alert } from "@/components/admin/ui/kit";
import { getAdminDictionary } from "@/i18n/admin";
import { formatCalendarDay, formatDay } from "@/i18n/admin/format";
import { fill } from "@/i18n/fill";
import { staffClub } from "@/server/admin/club";
import { requireStaff } from "@/server/admin/guard";
import { loadHasOrders } from "@/server/admin/overview/period";

export function generateMetadata(): Metadata {
  return { title: getAdminDictionary().overview.title };
}

type SearchParams = Awaited<PageProps<"/admin">["searchParams"]>;

function single(value: SearchParams[string]): string | undefined {
  return typeof value === "string" ? value : undefined;
}

/** فترة العرض من معاملات الرابط بتقويم النادي. */
function readRange(params: SearchParams, now: Date, timezone: string) {
  return parseRange(
    { range: single(params.range), from: single(params.from), to: single(params.to) },
    now,
    timezone,
  );
}

/** تنبيهات تسبق الأرقام: النسخ الاحتياطي ورسائل العميل التي لم تصل. */
function AlertSections(section: SectionProps) {
  return (
    <>
      <Suspense fallback={null}>
        <BackupAlertSection {...section} />
      </Suspense>
      <Slot fallback={null} dictionary={section.dictionary}>
        <MessagesAlertSection {...section} />
      </Slot>
    </>
  );
}

/**
 * نظرة عامة v2 (ADMIN_REDESIGN §5.1): مع الطلبات مؤشرات الفترة أول الصفحة قبل قائمة الإطلاق
 * (قرار المالك 2026-12-25). قبل البيع قائمة إطلاق مبنية على حالة النظام وإجراءات سريعة وأصفار
 * بسببها؛ ومع الطلبات مؤشرات الفترة بفروقها، والإيراد اليومي، والمبيعات حسب الاشتراك، والقمع. الفترة
 * في الرابط بتقويم النادي، وكل رقم من القاعدة على الخادم، وكل قسم بصلاحيته وفي حدّه (Suspense)؛ لا
 * ينتظر الرأس إلا «هل للنادي طلب». المحرر يُحوَّل كما كان.
 */
export default async function OverviewPage(props: PageProps<"/admin">) {
  const { staff } = await requireStaff("account.self");
  if (!hasPermission(staff.role, "overview.read")) {
    redirect(staffHomePath(staff.role));
  }
  const club = (await staffClub(staff.clubId)) ?? notFound();
  const now = new Date();
  const params = await props.searchParams;
  const { range, issue } = readRange(params, now, club.timezone);
  const hasOrders = await loadHasOrders(club);
  const dictionary = getAdminDictionary();
  const { overview } = dictionary;
  const section = { club, range, role: staff.role, now, dictionary };
  const days = { from: formatCalendarDay(range.from), to: formatCalendarDay(range.to) };
  return (
    <>
      <OverviewHeader
        eyebrow={fill(overview.today, { date: formatDay(now, club.timezone) })}
        title={fill(overview.greeting, { name: staff.displayName })}
        lead={
          <Suspense fallback={null}>
            <LeadText {...section} hasOrders={hasOrders} />
          </Suspense>
        }
      >
        <RangeControl
          range={range}
          text={overview.range}
          customLabel={fill(overview.range.describe.custom, days)}
          today={clubToday(now, club.timezone)}
        />
      </OverviewHeader>
      {issue === null ? null : <Alert tone="info">{overview.range.issues[issue]}</Alert>}
      <AlertSections {...section} />
      {hasOrders ? (
        <Slot fallback={<KpiSkeleton />} dictionary={dictionary}>
          <KpiCards club={club} range={range} text={overview.kpis} />
        </Slot>
      ) : null}
      <Slot fallback={<KpiSkeleton />} dictionary={dictionary}>
        <EmpirePulseSection clubId={staff.clubId} role={staff.role} text={overview.pulse} />
      </Slot>
      {hasOrders ? <PeriodSections {...section} /> : null}
      {hasPermission(staff.role, "system.read") || !hasOrders ? (
        <Slot fallback={<CardSkeleton kind="chart" />} dictionary={dictionary}>
          <LaunchSection {...section} hasOrders={hasOrders} />
        </Slot>
      ) : null}
      {hasOrders ? null : <KpiStrip currency={club.currency} text={overview.kpis} />}
      <SidePanels {...section} />
    </>
  );
}
