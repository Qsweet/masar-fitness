import styles from "./payment-method-picker.module.css";

/** شعارات مدى + Visa + Mastercard محاذاة LTR صارمة بلا أي تداخل نصي */
export function MadaLogo() {
  return (
    <span className={styles.logoGroup} dir="ltr" aria-hidden="true">
      <span className={styles.badgeMada}>
        <svg className={styles.madaBars} viewBox="0 0 24 20" fill="none">
          <rect x="0" y="2" width="22" height="6.5" rx="1.5" fill="#00A6E0" />
          <rect x="0" y="11.5" width="22" height="6.5" rx="1.5" fill="#8CC63F" />
        </svg>
        <span className={styles.madaWord}>mada</span>
      </span>
      <span className={styles.badgeVisa}>VISA</span>
      <span className={styles.badgeMc}>
        <svg className={styles.mcSvg} viewBox="0 0 28 18" fill="none">
          <circle cx="10" cy="9" r="7.5" fill="#EB001B" />
          <circle cx="18" cy="9" r="7.5" fill="#F79E1B" fillOpacity="0.88" />
        </svg>
      </span>
    </span>
  );
}

/** شعار Apple Pay الرسمي (أيقونة متجهة + نص Pay بـ flexbox LTR بدون أي تداخل) */
export function ApplePayLogo() {
  return (
    <span className={styles.badgeApple} dir="ltr" aria-hidden="true">
      <svg className={styles.appleSvg} viewBox="0 0 18 22" fill="none">
        <path
          d="M14.9 11.6c0-2.3 1.9-3.4 2-3.5-1.1-1.6-2.8-1.8-3.4-1.9-1.4-.1-2.8.9-3.5.9-.7 0-1.9-.8-3.1-.8-1.6 0-3 .9-3.8 2.4-1.6 2.8-.4 7 1.2 9.3.8 1.1 1.7 2.4 2.9 2.3 1.2 0 1.6-.7 3-.7 1.4 0 1.8.7 3 .7 1.2 0 2-1.1 2.8-2.2.9-1.3 1.2-2.5 1.3-2.6 0-.1-2.4-.9-2.4-3.9ZM12.5 4.7c.6-.8 1.1-1.9 1-3-.9 0-2.1.6-2.7 1.4-.6.7-1.1 1.8-.9 2.9 1 .1 2.1-.5 2.6-1.3Z"
          fill="#FFFFFF"
        />
      </svg>
      <span className={styles.appleWord}>Pay</span>
    </span>
  );
}

/** شعار Tabby الرسمي باللون النعناعي المعتمد */
export function TabbyLogo() {
  return (
    <span className={styles.badgeTabby} dir="ltr" aria-hidden="true">
      <span className={styles.tabbyWord}>tabby</span>
    </span>
  );
}

/** شعار Tamara الرسمي بالتدرج المعتمد */
export function TamaraLogo() {
  return (
    <span className={styles.badgeTamara} dir="ltr" aria-hidden="true">
      <span className={styles.tamaraWord}>tamara</span>
    </span>
  );
}
