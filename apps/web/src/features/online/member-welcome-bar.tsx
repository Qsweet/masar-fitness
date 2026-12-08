import type { OnlineGender } from "@masar/domain";
import Link from "next/link";
import type { Portal } from "./member";
import { computeJourneyProgress } from "./online-display";
import styles from "./member-welcome-bar.module.css";

function firstNameOf(raw: string | null | undefined, isF: boolean): string {
  const cleaned = (raw ?? "").trim();
  if (!cleaned || cleaned === "معاينة" || cleaned === "مشترك تجريبي") {
    return isF ? "بطلة يلا ستارت" : "بطل يلا ستارت";
  }
  return cleaned.split(/\s+/u)[0] ?? cleaned;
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
  const { currentDay, total, remaining, pct } = computeJourneyProgress(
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
            تخصيص الحساب
          </Link>
        </div>
      </div>
    </section>
  );
}
