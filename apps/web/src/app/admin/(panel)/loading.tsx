import { CardSkeleton, KpiSkeleton } from "@/components/admin/overview/skeleton";

/** هيكل تحميل فوري موحّد لكل صفحات لوحة التحكم (`/admin/*`) بلا وميض أو انزياح تخطيط. */
export default function AdminPanelLoading() {
  return (
    <div role="status" aria-label="جارٍ تحميل الصفحة">
      <KpiSkeleton />
      <CardSkeleton kind="chart" />
    </div>
  );
}
