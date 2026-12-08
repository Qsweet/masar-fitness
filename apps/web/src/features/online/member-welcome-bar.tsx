import type { OnlineGender } from "@masar/domain";
import Link from "next/link";
import type { Portal } from "./member";
import styles from "./member-welcome-bar.module.css";

const MS_PER_DAY = 86_400_000;
const FULL_PCT = 100;
const MIN_PCT = 4;

function firstNameOf(raw: string | null | undefined, isF: boolean): string {
  const cleaned = (raw ?? "").trim();
  if (!cleaned || cleaned === "معاينة") return isF ? "بطلة يلا ستارت" : "بطل يلا ستارت";
  return cleaned.split(/\s+/u)[0] ?? cleaned;
}

function journeyNumbers(grantedAt: Date | null, expiresAt: Date | null, totalDays: number) {
  const now = Date.now();
  const total = Math.max(1, totalDays);
  const elapsed = grantedAt ? Math.max(1, Math.floor((now - grantedAt.getTime()) / MS_PER_DAY) + 1) : 1;
  const currentDay = Math.min(total, elapsed);
  const remaining = expiresAt
    ? Math.max(0, Math.ceil((expiresAt.getTime() - now) / MS_PER_DAY))
    : Math.max(0, total - currentDay);
  const pct = Math.min(FULL_PCT, Math.max(MIN_PCT, Math.round((currentDay / total) * FULL_PCT)));
  return { currentDay, total, remaining, pct };
}

/**
 * شريط الهوية الشخصية والترحيب الحي أعلى حساب المشترك:
 * يمنح المشترك/ة إحساسًا فوريًا بأنه داخل حسابه الخاص (الاسم، الأفاتار، عدّاد الـ 42 يومًا، وخصومات المتجر).
 */
export function MemberWelcomeBar({
  portal,
  gender,
}: {
  readonly portal: Portal;
  readonly gender: OnlineGender;
}) {
  const isF = gender === "female";
  const { enrollment } = portal;
  const name = firstNameOf(enrollment.order.customerName, isF);
  const initial = Array.from(name)[0] ?? (isF ? "ي" : "م");
  const { currentDay, total, remaining, pct } = journeyNumbers(
    enrollment.grantedAt,
    enrollment.expiresAt,
    enrollment.offer.accessDays,
  );

  return (
    <section className={styles.bar} data-gender={gender} aria-label="هوية حسابك الشخصي">
      <div className={styles.identity}>
        <span className={styles.avatar} aria-hidden="true">{initial}</span>
        <div className={styles.copy}>
          <div className={styles.nameRow}>
            <strong className={styles.greeting}>
              {isF ? `أهلاً بكِ يا ${name}` : `أهلاً بك يا ${name}`}
            </strong>
            <span className={styles.statusBadge}>عضوية نشطة ✓</span>
          </div>
          <p className={styles.meta}>
            {isF
              ? `حسابكِ الشخصي في يلا ستارت · اليوم ${String(currentDay)} من ${String(total)} · متبقي ${String(remaining)} يومًا`
              : `حسابك الشخصي في يلا ستارت · اليوم ${String(currentDay)} من ${String(total)} · متبقي ${String(remaining)} يومًا`}
          </p>
        </div>
      </div>

      <div className={styles.rightCol}>
        <div className={styles.progressWrap}>
          <div className={styles.progressHead}>
            <span>تقدّم الرحلة</span>
            <strong dir="ltr">{currentDay}/{total}</strong>
          </div>
          <div className={styles.track} aria-hidden="true">
            <span className={styles.fill} style={{ width: `${String(pct)}%` }} />
          </div>
        </div>
        <div className={styles.links}>
          <Link href="/ar/store" className={styles.perkLink}>
            {isF ? "خصوماتكِ في المتجر ←" : "خصوماتك في المتجر ←"}
          </Link>
          <Link href="/online/account" className={styles.profileLink}>
            {isF ? "تخصيص الحساب" : "تخصيص الحساب"}
          </Link>
        </div>
      </div>
    </section>
  );
}
