import { cx } from "@/lib/cx";
import styles from "./payment-brand-logos.module.css";

function MadaLogo() {
  return (
    <span className={styles.badge} dir="ltr" title="مدى mada" role="img" aria-label="مدى mada">
      <svg width="18" height="16" viewBox="0 0 18 16" fill="none" aria-hidden="true">
        <rect x="0" y="1" width="17" height="5.5" rx="2.5" fill="#00A859" />
        <rect x="0" y="9.5" width="17" height="5.5" rx="2.5" fill="#0072CE" />
      </svg>
      <span className={styles.madaText}>mada</span>
    </span>
  );
}

function ApplePayLogo() {
  return (
    <span
      className={cx(styles.badge, styles.appleBadge)}
      dir="ltr"
      title="Apple Pay"
      role="img"
      aria-label="Apple Pay"
    >
      <svg width="13" height="16" viewBox="0 0 16 20" fill="none" aria-hidden="true">
        <path
          d="M12.4 3.2c.6-.7 1-1.7.9-2.7-.9 0-2 .6-2.6 1.3-.5.6-1 1.6-.9 2.6 1 .1 2-.5 2.6-1.2zm.9 1.4c-1.4-.1-2.6.8-3.3.8-.7 0-1.7-.8-2.8-.7-1.5 0-2.8.8-3.5 2.1-1.5 2.6-.4 6.4 1.1 8.5.7 1 1.6 2.2 2.7 2.1 1.1 0 1.5-.7 2.8-.7 1.3 0 1.7.7 2.8.7 1.2 0 1.9-1 2.6-2.1.8-1.2 1.2-2.4 1.2-2.4 0 0-2.3-.9-2.3-3.5 0-2.2 1.8-3.2 1.9-3.3-1-1.5-2.6-1.5-3.2-1.5z"
          fill="#FFFFFF"
        />
      </svg>
      <span className={styles.appleText}>Pay</span>
    </span>
  );
}

function VisaLogo() {
  return (
    <span className={styles.badge} dir="ltr" title="Visa" role="img" aria-label="Visa">
      <span className={styles.visaText}>VISA</span>
    </span>
  );
}

function MastercardLogo() {
  return (
    <span className={styles.badge} dir="ltr" title="Mastercard" role="img" aria-label="Mastercard">
      <svg width="28" height="18" viewBox="0 0 28 18" fill="none" aria-hidden="true">
        <circle cx="9.5" cy="9" r="7.5" fill="#EB001B" />
        <circle cx="18.5" cy="9" r="7.5" fill="#F79E1B" />
        <path d="M14 3.15a7.48 7.48 0 0 0 0 11.7 7.48 7.48 0 0 0 0-11.7Z" fill="#FF5F00" />
      </svg>
    </span>
  );
}

export function PaymentBrandLogos({
  showTabby = false,
  showTamara = false,
  showSslCaption = true,
}: {
  readonly showTabby?: boolean;
  readonly showTamara?: boolean;
  readonly showSslCaption?: boolean;
}) {
  return (
    <div className={styles.wrap} role="group" aria-label="وسائل الدفع السعودية المعتمدة">
      <div className={styles.row}>
        <MadaLogo />
        <ApplePayLogo />
        <VisaLogo />
        <MastercardLogo />
        {showTabby && (
          <span className={cx(styles.badge, styles.tabbyBadge)} dir="ltr">
            tabby
          </span>
        )}
        {showTamara && (
          <span className={cx(styles.badge, styles.tamaraBadge)} dir="ltr">
            tamara
          </span>
        )}
      </div>
      {showSslCaption && (
        <div className={styles.sslBar}>
          <svg
            className={styles.sslIcon}
            width="15"
            height="15"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.4"
            aria-hidden="true"
          >
            <rect x="4" y="11" width="16" height="10" rx="2" />
            <path d="M8 11V7a4 4 0 0 1 8 0v4" />
          </svg>
          <span>
            دفع آمن مشفّر <bdi dir="ltr">256-bit SSL</bdi> عبر ميسّر · دفعة واحدة بلا تجديد تلقائي
          </span>
        </div>
      )}
    </div>
  );
}
