import { cx } from "@/lib/cx";
import styles from "./payment-brand-logos.module.css";

function MadaLogo() {
  return (
    <span className={styles.badge} title="مدى mada" aria-label="مدى mada">
      <svg width="64" height="22" viewBox="0 0 64 22" fill="none" aria-hidden="true">
        <rect x="2" y="4" width="16" height="5.5" rx="2.5" fill="#00A859" />
        <rect x="2" y="12.5" width="16" height="5.5" rx="2.5" fill="#0072CE" />
        <text x="22" y="15.5" fill="#0F172A" fontFamily="Arial, sans-serif" fontSize="12.5" fontWeight="900">
          mada
        </text>
      </svg>
    </span>
  );
}

function ApplePayLogo() {
  return (
    <span className={cx(styles.badge, styles.appleBadge)} title="Apple Pay" aria-label="Apple Pay">
      <svg width="58" height="22" viewBox="0 0 58 22" fill="none" aria-hidden="true">
        <path
          d="M15.4 6.2c.6-.7 1-1.7.9-2.7-.9 0-2 .6-2.6 1.3-.5.6-1 1.6-.9 2.6 1 .1 2-.5 2.6-1.2zm.9 1.4c-1.4-.1-2.6.8-3.3.8-.7 0-1.7-.8-2.8-.7-1.5 0-2.8.8-3.5 2.1-1.5 2.6-.4 6.4 1.1 8.5.7 1 1.6 2.2 2.7 2.1 1.1 0 1.5-.7 2.8-.7 1.3 0 1.7.7 2.8.7 1.2 0 1.9-1 2.6-2.1.8-1.2 1.2-2.4 1.2-2.4 0 0-2.3-.9-2.3-3.5 0-2.2 1.8-3.2 1.9-3.3-1-1.5-2.6-1.5-3.2-1.5z"
          fill="#FFFFFF"
        />
        <text x="23" y="15.8" fill="#FFFFFF" fontFamily="-apple-system, BlinkMacSystemFont, Arial, sans-serif" fontSize="12.5" fontWeight="700">
          Pay
        </text>
      </svg>
    </span>
  );
}

function VisaLogo() {
  return (
    <span className={styles.badge} title="Visa" aria-label="Visa">
      <svg width="46" height="22" viewBox="0 0 46 22" fill="none" aria-hidden="true">
        <text
          x="3"
          y="16.2"
          fill="#1A1F71"
          fontFamily="Arial, sans-serif"
          fontSize="14.5"
          fontWeight="900"
          fontStyle="italic"
          letterSpacing="-0.5"
        >
          VISA
        </text>
      </svg>
    </span>
  );
}

function MastercardLogo() {
  return (
    <span className={styles.badge} title="Mastercard" aria-label="Mastercard">
      <svg width="38" height="22" viewBox="0 0 38 22" fill="none" aria-hidden="true">
        <circle cx="14" cy="11" r="7.5" fill="#EB001B" />
        <circle cx="24" cy="11" r="7.5" fill="#F79E1B" />
        <path
          d="M19 5.15a7.48 7.48 0 0 0 0 11.7 7.48 7.48 0 0 0 0-11.7Z"
          fill="#FF5F00"
        />
      </svg>
    </span>
  );
}

function TabbyLogo() {
  return (
    <span className={cx(styles.badge, styles.tabbyBadge)} title="Tabby تابي" aria-label="Tabby تابي">
      <svg width="50" height="22" viewBox="0 0 50 22" fill="none" aria-hidden="true">
        <text x="5" y="15.5" fill="#11181C" fontFamily="Arial, sans-serif" fontSize="13" fontWeight="900">
          tabby
        </text>
      </svg>
    </span>
  );
}

function TamaraLogo() {
  return (
    <span className={cx(styles.badge, styles.tamaraBadge)} title="Tamara تمارا" aria-label="Tamara تمارا">
      <svg width="58" height="22" viewBox="0 0 58 22" fill="none" aria-hidden="true">
        <text x="4" y="15.5" fill="#1E1B4B" fontFamily="Arial, sans-serif" fontSize="12.5" fontWeight="900">
          tamara
        </text>
      </svg>
    </span>
  );
}

export function PaymentBrandLogos({
  showTabby = false,
  showTamara = false,
  showSslCaption = true,
  caption = "دفع آمن مشفّر 256-bit SSL عبر ميسّر · دفعة واحدة بلا تجديد تلقائي",
}: {
  readonly showTabby?: boolean;
  readonly showTamara?: boolean;
  readonly showSslCaption?: boolean;
  readonly caption?: string;
}) {
  return (
    <div className={styles.wrap} aria-label="وسائل الدفع السعودية المعتمدة">
      <div className={styles.row}>
        <MadaLogo />
        <ApplePayLogo />
        <VisaLogo />
        <MastercardLogo />
        {showTabby && <TabbyLogo />}
        {showTamara && <TamaraLogo />}
      </div>
      {showSslCaption && (
        <div className={styles.sslBar}>
          <svg className={styles.sslIcon} width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" aria-hidden="true">
            <rect x="4" y="11" width="16" height="10" rx="2" />
            <path d="M8 11V7a4 4 0 0 1 8 0v4" />
          </svg>
          <span>{caption}</span>
        </div>
      )}
    </div>
  );
}
