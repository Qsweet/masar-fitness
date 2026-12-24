import { hasPermission, type StaffRole } from "@masar/domain";
import Link from "next/link";
import { ADMIN_ROUTES } from "@/config/admin";
import { formatNumber } from "@/i18n/format";
import { loadEmpirePulse, type EmpirePulseSnapshot } from "@/server/admin/overview/empire-pulse";
import styles from "./empire-pulse.module.css";

const HALALA_PER_SAR = 100;

function toSar(minor: number): string {
  return `${formatNumber(Math.round(minor / HALALA_PER_SAR))} ر.س`;
}

interface QueueItem {
  readonly href: string;
  readonly label: string;
  readonly count: number;
}

function buildQueue(data: EmpirePulseSnapshot, role: StaffRole): readonly QueueItem[] {
  const items: QueueItem[] = [];
  if (data.awaitingPaymentOrders > 0) {
    items.push({
      href: `${ADMIN_ROUTES.orders}?tab=awaiting`,
      label: "طلبات بانتظار الدفع",
      count: data.awaitingPaymentOrders,
    });
  }
  if (data.yallaStartOpenCases > 0 && hasPermission(role, "health.read")) {
    items.push({
      href: ADMIN_ROUTES.onlineCases,
      label: "تذاكر مدرب مفتوحة",
      count: data.yallaStartOpenCases,
    });
  }
  if (data.expiringMemberships14d > 0) {
    items.push({
      href: ADMIN_ROUTES.onlineEnrollments,
      label: "اشتراكات تنتهي خلال 14 يومًا",
      count: data.expiringMemberships14d,
    });
  }
  if (data.lowCodeOffersCount > 0) {
    items.push({
      href: ADMIN_ROUTES.partners,
      label: "عروض شركاء بمخزون أكواد منخفض",
      count: data.lowCodeOffersCount,
    });
  }
  return items;
}

function ActionQueueStrip({ items }: { readonly items: readonly QueueItem[] }) {
  if (items.length === 0) return null;
  return (
    <div className={styles.queueBar} role="region" aria-label="ما يحتاج قرارًا الآن">
      <span className={styles.queueTitle}>ما يحتاج قرارًا الآن:</span>
      {items.map((item) => (
        <Link key={item.label} href={item.href} prefetch={false} className={styles.queueChip}>
          <span>{item.label}</span>
          <strong className={styles.chipCount}>{formatNumber(item.count)}</strong>
        </Link>
      ))}
    </div>
  );
}

interface EmpirePulseProps {
  readonly clubId: string;
  readonly role: StaffRole;
}

/** شريط النبض التنفيذي الموحّد في `/admin`: يجمع المحفظة + الشركاء + يلا ستارت + رادار التجديد. */
export async function EmpirePulseSection({ clubId, role }: EmpirePulseProps) {
  const data = await loadEmpirePulse(clubId);
  const queue = buildQueue(data, role);

  return (
    <section className={styles.wrap} aria-label="نبض المنظومة الموحّد">
      <ActionQueueStrip items={queue} />
      <div className={styles.sectionHead}>
        <h2 className={styles.sectionTitle}>
          نبض المنظومة الموحّد (المحفظة · الشركاء · يلا ستارت · التجديد)
        </h2>
        <span className={styles.sectionHint}>قراءة حيّة مباشرة من قاعدة البيانات</span>
      </div>
      <div className={styles.pulseGrid}>
        <Link href={ADMIN_ROUTES.customers} className={styles.pulseCard}>
          <span className={styles.pulseLabel}>الرصيد العائم بالمحافظ (Wallet Float)</span>
          <p className={styles.pulseValue}>{toSar(data.walletFloatMinor)}</p>
          <p className={styles.pulseMeta}>
            رصيد مكافآت: {toSar(data.walletBonusMinor)} · {formatNumber(data.walletCount)} محفظة
          </p>
        </Link>
        <Link href={ADMIN_ROUTES.partners} className={styles.pulseCard}>
          <span className={styles.pulseLabel}>مبيعات شبكة الشركاء (Partner GMV)</span>
          <p className={styles.pulseValue}>{toSar(data.partnerGmvMinor)}</p>
          <p className={styles.pulseMeta}>
            {formatNumber(data.partnerRedeemedCount)} استفادة مؤكدة ·{" "}
            {formatNumber(data.lowCodeOffersCount)} عرض بمخزون منخفض
          </p>
        </Link>
        <Link href={ADMIN_ROUTES.online} className={styles.pulseCard}>
          <span className={styles.pulseLabel}>مشتركو يلا ستارت النشطون</span>
          <p className={styles.pulseValue}>{formatNumber(data.yallaStartActiveEnrollments)}</p>
          <p className={styles.pulseMeta}>
            تذاكر مدرب مفتوحة: {formatNumber(data.yallaStartOpenCases)}
          </p>
        </Link>
        <Link href={ADMIN_ROUTES.orders} className={styles.pulseCard}>
          <span className={styles.pulseLabel}>رادار انتهاء الاشتراكات (14 يومًا)</span>
          <p className={styles.pulseValue}>{formatNumber(data.expiringMemberships14d)}</p>
          <p className={styles.pulseMeta}>
            طلبات بانتظار الدفع: {formatNumber(data.awaitingPaymentOrders)}
          </p>
        </Link>
      </div>
    </section>
  );
}
