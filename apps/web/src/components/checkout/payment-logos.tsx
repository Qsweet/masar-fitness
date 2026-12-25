import type { BnplAvailability } from "@masar/payments";
import Image from "next/image";
import madaSvg from "@/assets/payments/mada.svg";
import tabbySvg from "@/assets/payments/tabby.svg";
import tamaraSvg from "@/assets/payments/tamara.svg";
import { cx } from "@/lib/cx";
import styles from "./payment-logos.module.css";

/** شعار مدى الرسمي (SVG متجه أصلي — عربي وإنجليزي بألوان المدفوعات السعودية المعتمدة) */
export function MadaBadge() {
  return (
    <span className={cx(styles.badge, styles.lightCard)} dir="ltr" aria-hidden="true">
      <Image src={madaSvg} alt="" unoptimized className={styles.madaImg} />
    </span>
  );
}

/** شعار Visa الرسمي بمسار متجه هندسي أصلي */
export function VisaBadge() {
  return (
    <span className={cx(styles.badge, styles.lightCard)} dir="ltr" aria-hidden="true">
      <svg className={styles.visaSvg} viewBox="0 7.5 24 9" fill="none">
        <path
          d="M9.112 8.262L5.97 15.758H3.92L2.374 9.775c-.094-.368-.175-.503-.461-.658C1.447 8.864.677 8.627 0 8.479l.046-.217h3.3a.904.904 0 01.894.764l.817 4.338 2.018-5.102zm8.033 5.049c.008-1.979-2.736-2.088-2.717-2.972.006-.269.262-.555.822-.628a3.66 3.66 0 011.913.336l.34-1.59a5.207 5.207 0 00-1.814-.333c-1.917 0-3.266 1.02-3.278 2.479-.012 1.079.963 1.68 1.698 2.04.756.367 1.01.603 1.006.931-.005.504-.602.725-1.16.734-.975.015-1.54-.263-1.992-.473l-.351 1.642c.453.208 1.289.39 2.156.398 2.037 0 3.37-1.006 3.377-2.564m5.061 2.447H24l-1.565-7.496h-1.656a.883.883 0 00-.826.55l-2.909 6.946h2.036l.405-1.12h2.488zm-2.163-2.656l1.02-2.815.588 2.815zm-8.16-4.84l-1.603 7.496H8.34l1.605-7.496z"
          fill="#1434CB"
        />
      </svg>
    </span>
  );
}

/** شعار Mastercard الرسمي ثلاثي الألوان بمسار التقاطع الدقيق */
export function MastercardBadge() {
  return (
    <span className={cx(styles.badge, styles.lightCard)} dir="ltr" aria-hidden="true">
      <svg className={styles.mcSvg} viewBox="0 0 36 22" fill="none">
        <circle cx="12.5" cy="11" r="8.5" fill="#EB001B" />
        <circle cx="23.5" cy="11" r="8.5" fill="#F79E1B" />
        <path d="M18 4.52A8.5 8.5 0 0 0 18 17.48A8.5 8.5 0 0 0 18 4.52Z" fill="#FF5F00" />
      </svg>
    </span>
  );
}

/** مجموعة شعارات البطاقات (مدى + Visa + Mastercard) بصف LTR متقن */
export function MadaLogo() {
  return (
    <span className={styles.group} dir="ltr" aria-hidden="true">
      <MadaBadge />
      <VisaBadge />
      <MastercardBadge />
    </span>
  );
}

/** شعار Apple Pay الرسمي بمسارات Apple المتجهة الأصلية على خلفية سوداء فاخرة بلا إطار مزدوج */
export function ApplePayLogo() {
  return (
    <span className={cx(styles.badge, styles.appleCard)} dir="ltr" aria-hidden="true">
      <svg className={styles.appleSvg} viewBox="22 27 122 55" fill="none">
        <path
          d="M45.1862,35.64053c1.41724-1.77266,2.37897-4.15282,2.12532-6.58506c-2.07464,0.10316-4.60634,1.36871-6.07207,3.14276c-1.31607,1.5192-2.4809,3.99902-2.17723,6.3293C41.39111,38.72954,43.71785,37.36345,45.1862,35.64053"
          fill="#FFFFFF"
        />
        <path
          d="M47.28506,38.98252c-3.38211-0.20146-6.25773,1.91951-7.87286,1.91951c-1.61602,0-4.08931-1.81799-6.76438-1.76899c-3.48177,0.05114-6.71245,2.01976-8.4793,5.15079c-3.63411,6.2636-0.95904,15.55471,2.57494,20.65606c1.71618,2.5238,3.78447,5.30269,6.50976,5.20287c2.57494-0.10104,3.58421-1.66732,6.71416-1.66732c3.12765,0,4.03679,1.66732,6.76252,1.61681c2.82665-0.05054,4.59381-2.52506,6.30997-5.05132c1.96878-2.877,2.77473-5.65498,2.82542-5.80748c-0.0507-0.05051-5.45058-2.12204-5.50065-8.33358c-0.05098-5.20101,4.23951-7.6749,4.44144-7.82832C52.3832,39.4881,48.5975,39.08404,47.28506,38.98252"
          fill="#FFFFFF"
        />
        <path
          d="M76.73385,31.94381c7.35096,0,12.4697,5.06708,12.4697,12.44437c0,7.40363-5.22407,12.49704-12.65403,12.49704h-8.13892v12.94318h-5.88037v-37.8846H76.73385z M68.41059,51.9493h6.74732c5.11975,0,8.0336-2.75636,8.0336-7.53479c0-4.77792-2.91385-7.50845-8.00727-7.50845h-6.77365V51.9493z"
          fill="#FFFFFF"
        />
        <path
          d="M90.73997,61.97864c0-4.8311,3.70182-7.79761,10.26583-8.16526l7.56061-0.44614v-2.12639c0-3.07185-2.07423-4.90959-5.53905-4.90959c-3.28251,0-5.33041,1.57492-5.82871,4.04313h-5.35574c0.31499-4.98859,4.56777-8.66407,11.3941-8.66407c6.69466,0,10.97377,3.54432,10.97377,9.08388v19.03421h-5.43472v-4.54194h-0.13065c-1.60125,3.07185-5.09341,5.01441-8.71623,5.01441C94.52078,70.30088,90.73997,66.94038,90.73997,61.97864z M108.56641,59.4846v-2.17905l-6.8,0.41981c-3.38683,0.23649-5.30306,1.73291-5.30306,4.09579c0,2.41504,1.99523,3.99046,5.04075,3.99046C105.46823,65.81161,108.56641,63.08108,108.56641,59.4846z"
          fill="#FFFFFF"
        />
        <path
          d="M119.34167,79.9889v-4.5946c0.4193,0.10483,1.36425,0.10483,1.83723,0.10483c2.6252,0,4.04313-1.10245,4.90908-3.9378c0-0.05267,0.49931-1.68025,0.49931-1.70658l-9.97616-27.64562h6.14268l6.98432,22.47371h0.10432l6.98433-22.47371h5.9857l-10.34483,29.06304c-2.36186,6.69517-5.0924,8.84789-10.81577,8.84789C121.17891,80.12006,119.76098,80.06739,119.34167,79.9889z"
          fill="#FFFFFF"
        />
      </svg>
    </span>
  );
}

/** شعارا مزوّدي التقسيط في شرائط الثقة: كل شعار يظهر حين تُضبط مفاتيح مزوّده وحده (`bnplAvailability`). */
export function BnplLogos({ bnpl }: { readonly bnpl: BnplAvailability }) {
  return (
    <>
      {bnpl.tabby ? <TabbyLogo /> : null}
      {bnpl.tamara ? <TamaraLogo /> : null}
    </>
  );
}

/** شعار Tabby الرسمي (SVG متجه أصلي على اللون النعناعي المعتمد) */
export function TabbyLogo() {
  return (
    <span className={cx(styles.badge, styles.tabbyCard)} dir="ltr" aria-hidden="true">
      <Image src={tabbySvg} alt="" unoptimized className={styles.tabbyImg} />
    </span>
  );
}

/** شعار Tamara الرسمي (SVG متجه أصلي على التدرج المعتمد) */
export function TamaraLogo() {
  return (
    <span className={cx(styles.badge, styles.tamaraCard)} dir="ltr" aria-hidden="true">
      <Image src={tamaraSvg} alt="" unoptimized className={styles.tamaraImg} />
    </span>
  );
}

/** شارة التحويل البنكي الزجاجية الداكنة المتناغمة مع التذييل */
export function BankTransferBadge({ label }: { readonly label: string }) {
  return (
    <span className={cx(styles.badge, styles.bankCard)}>
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        aria-hidden="true"
      >
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          d="M3 10h18M5 10v8m4-8v8m6-8v8m4-8v8M2 18h20M12 3 3 8h18l-9-5Z"
        />
      </svg>
      <span>{label}</span>
    </span>
  );
}
