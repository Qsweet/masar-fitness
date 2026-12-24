"use client";

import { buttonClass } from "@/components/ui/button-link";
import { Icon } from "@/components/ui/icon";
import { ONLINE_PATH } from "@/config/routes";
import type { Dictionary } from "@/i18n/dictionaries";
import { fill } from "@/i18n/fill";
import type { Locale } from "@/i18n/locales";
import styles from "./member-portal.module.css";

interface PortalHeaderProps {
  readonly locale: Locale;
  readonly copy: Dictionary["memberPortal"];
  readonly displayName: string;
  readonly maskedPhone: string;
  readonly showOnline: boolean;
  readonly onLogout: () => void;
}

/** شريط الهوية التنفيذي العلوي لصفحة حسابي: الأفاتار الذهبي، الجوال المقنّع، اختصار يلا ستارت، وتسجيل الخروج. */
export function PortalHeader({
  locale,
  copy,
  displayName,
  maskedPhone,
  showOnline,
  onLogout,
}: PortalHeaderProps) {
  const initial = displayName.trim().charAt(0) || "م";
  return (
    <header className={styles.identityBar}>
      <div className={styles.identityMain}>
        <span className={styles.avatar} aria-hidden="true">
          {initial}
        </span>
        <div className={styles.identityMeta}>
          <h2 className={styles.greeting}>{fill(copy.greeting, { name: displayName })}</h2>
          <div className={styles.metaRow}>
            <span dir="ltr">{maskedPhone}</span>
            <span className={styles.previewPill}>{copy.previewBadge}</span>
          </div>
        </div>
      </div>
      <div className={styles.identityActions}>
        {showOnline ? (
          /*
            تنقل كامل عمدًا لا `<Link>`: وثيقة ‎/online‎ تُخدَّم بسياسة CSP أوسع (wasm وworker لتحليل الحركة)
            وبـPermissions-Policy تسمح بالكاميرا (`proxy.ts` و`next.config.ts`). التنقل داخل التطبيق يُبقي
            ترويسات وثيقة ‎/account‎ فيتعطل فحص الكاميرا. الرابط نسبي، فيبقى على المضيف نفسه.
          */
          <a href={ONLINE_PATH} className={styles.ysShortcut}>
            <span>{locale === "ar" ? "يلا ستارت" : "Yalla Start"}</span>
            <Icon name="arrow" />
          </a>
        ) : null}
        <button type="button" className={buttonClass("outline")} onClick={onLogout}>
          {copy.logout}
        </button>
      </div>
    </header>
  );
}
