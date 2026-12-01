import styles from "./payment-method-picker.module.css";

/** شعار مدى الرسمي + أيقونة البطاقات */
export function MadaLogo() {
  return (
    <span className={styles.brandBadgeMada} aria-hidden="true">
      <svg className={styles.brandSvg} viewBox="0 0 112 36" fill="none">
        <rect x="4" y="8" width="22" height="8" rx="2" fill="#00A6E0" />
        <rect x="4" y="20" width="22" height="8" rx="2" fill="#8CC63F" />
        <text
          x="33"
          y="25"
          fill="#0F172A"
          fontFamily="system-ui, -apple-system, sans-serif"
          fontSize="19"
          fontWeight="800"
        >
          mada
        </text>
      </svg>
    </span>
  );
}

/** شعار Apple Pay الرسمي (أبيض ناصع على أسود ثابت في الوضعين الليلي والنهاري) */
export function ApplePayLogo() {
  return (
    <span className={styles.brandBadgeApple} aria-hidden="true">
      <svg className={styles.brandSvg} viewBox="0 0 96 36" fill="none">
        <path
          d="M27.3 12.7c.8-1 1.3-2.3 1.2-3.7-1.2.1-2.6.8-3.4 1.8-.7.8-1.4 2.2-1.2 3.5 1.3.1 2.6-.6 3.4-1.6Zm1.2 1.9c-1.9-.1-3.5 1.1-4.4 1.1-.9 0-2.3-1-3.8-1-2 0-3.8 1.1-4.8 2.9-2.1 3.5-.5 8.8 1.5 11.7 1 1.4 2.1 3 3.6 2.9 1.5-.1 2-.9 3.8-.9 1.7 0 2.2.9 3.8.9 1.6 0 2.5-1.4 3.5-2.8 1.1-1.6 1.6-3.2 1.6-3.3 0-.1-3.1-1.2-3.1-4.7 0-2.9 2.4-4.3 2.5-4.4-1.4-2-3.5-2.3-4.2-2.4Z"
          fill="#FFFFFF"
        />
        <text
          x="39"
          y="25"
          fill="#FFFFFF"
          fontFamily="system-ui, -apple-system, sans-serif"
          fontSize="18"
          fontWeight="600"
        >
          Pay
        </text>
      </svg>
    </span>
  );
}

/** شعار Tabby الرسمي باللون النعناعي المعتمد */
export function TabbyLogo() {
  return (
    <span className={styles.brandBadgeTabby} aria-hidden="true">
      <svg className={styles.brandSvg} viewBox="0 0 96 36" fill="none">
        <text
          x="48"
          y="24"
          textAnchor="middle"
          fill="#0F172A"
          fontFamily="system-ui, -apple-system, sans-serif"
          fontSize="20"
          fontWeight="800"
        >
          tabby
        </text>
      </svg>
    </span>
  );
}

/** شعار Tamara الرسمي بالتدرج المعتمد */
export function TamaraLogo() {
  return (
    <span className={styles.brandBadgeTamara} aria-hidden="true">
      <svg className={styles.brandSvg} viewBox="0 0 106 36" fill="none">
        <text
          x="53"
          y="24"
          textAnchor="middle"
          fill="#1F1616"
          fontFamily="system-ui, -apple-system, sans-serif"
          fontSize="19"
          fontWeight="800"
        >
          tamara
        </text>
      </svg>
    </span>
  );
}
