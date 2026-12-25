import type { StaffRole } from "@masar/domain";
import Link from "next/link";
import { ADMIN_ROUTES } from "@/config/admin";
import type { AdminDictionary } from "@/i18n/admin";
import { fill } from "@/i18n/fill";
import { formatNumber, moneyParts } from "@/i18n/format";
import { EXPIRY_WINDOW_DAYS, loadEmpirePulse } from "@/server/admin/overview/empire-pulse";
import { MoneyStat, Stat, StatGrid } from "../ui/stats";
import { buildQueue, type QueueItem } from "./decision-queue";
import styles from "./empire-pulse.module.css";

type Text = AdminDictionary["overview"]["pulse"];

function Queue({ items, label }: { readonly items: readonly QueueItem[]; readonly label: string }) {
  if (items.length === 0) {
    return null;
  }
  return (
    <nav className={styles.queue} aria-label={label}>
      <span className={styles.queueTitle}>{label}</span>
      <ul className={styles.queueList}>
        {items.map((item) => (
          <li key={item.href}>
            <Link href={item.href} prefetch={false} className={styles.chip}>
              {item.label}
              <bdi className={styles.chipCount}>{formatNumber(item.count)}</bdi>
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

interface EmpirePulseProps {
  readonly clubId: string;
  /** دور الموظف: شرائح المتابعة لمن يفتح رابطها وحده. */
  readonly role: StaffRole;
  readonly text: Text;
}

/**
 * ما لا تغطيه مؤشرات المبيعات في «نظرة عامة»: أرصدة المحافظ، مبيعات الشركاء، مشتركو يلا ستارت، وما
 * ينتهي قريبًا. فوقها بنود المتابعة. أرقام لحظية لا تتبع الفترة المختارة.
 */
export async function EmpirePulseSection({ clubId, role, text }: EmpirePulseProps) {
  const data = await loadEmpirePulse(clubId);
  const count = (value: number) => ({ count: formatNumber(value) });
  const bonusParts = moneyParts(data.walletBonus, "ar");
  const bonus = `${bonusParts.amount} ${bonusParts.unit}`;
  return (
    <section className={styles.wrap} aria-labelledby="pulse-title">
      <Queue items={buildQueue(data, role, text.queue)} label={text.queueLabel} />
      <h2 id="pulse-title" className={styles.title}>
        {text.title}
      </h2>
      <StatGrid label={text.title}>
        <MoneyStat
          label={text.wallet}
          value={data.walletFloat}
          hint={fill(text.walletHint, { ...count(data.walletCount), bonus })}
          href={ADMIN_ROUTES.customers}
        />
        <MoneyStat
          label={text.partnerSales}
          value={data.partnerSales}
          hint={fill(text.partnerSalesHint, count(data.partnerRedeemedCount))}
          href={ADMIN_ROUTES.partners}
        />
        <Stat
          label={text.online}
          value={formatNumber(data.yallaStartActiveEnrollments)}
          hint={fill(text.onlineHint, count(data.yallaStartOpenCases))}
          href={ADMIN_ROUTES.online}
        />
        <Stat
          label={fill(text.expiring, { days: String(EXPIRY_WINDOW_DAYS) })}
          value={formatNumber(data.expiringClub + data.expiringOnline)}
          hint={fill(text.expiringHint, {
            club: formatNumber(data.expiringClub),
            online: formatNumber(data.expiringOnline),
          })}
        />
      </StatGrid>
    </section>
  );
}
