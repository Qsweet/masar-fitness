import { WhatsappMark } from "@/components/ui/whatsapp-mark";
import { WhatsappTextLink } from "@/components/ui/whatsapp-text-link";
import { buttonClass } from "@/components/ui/button-link";
import { formatDate } from "@/i18n/dates";
import type { Dictionary } from "@/i18n/dictionaries";
import { fill } from "@/i18n/fill";
import type { Locale } from "@/i18n/locales";
import styles from "./free-trial.module.css";

/** نصوص نتيجة الطلب من القاموس (`contact.trialPass`)، ورابط واتساب المباشر القائم (`contact.direct`). */
export interface TrialOutcomeLabels {
  readonly pass: Dictionary["contact"]["trialPass"];
  readonly direct: string;
}

/** ما كتبه الزائر، لرسالة واتساب الجاهزة. */
export interface TrialVisitor {
  readonly name: string;
  readonly mobile: string;
  readonly goal: string;
  readonly slot: string;
}

/** تذكرة محفوظة عندنا: جديدة، أو تذكرة الجوال نفسها الصادرة من قبل. */
export interface SavedPass {
  readonly status: "issued" | "existing";
  readonly code: string;
  /** يوم نهاية الصلاحية بتقويم النادي (‎YYYY-MM-DD‎). */
  readonly expiresOn: string;
}

function IssuedPassView({
  locale,
  visitor,
  pass,
  labels,
  whatsappBaseHref,
}: {
  readonly locale: Locale;
  readonly visitor: TrialVisitor;
  readonly pass: SavedPass;
  readonly labels: TrialOutcomeLabels;
  readonly whatsappBaseHref: string;
}) {
  const isAr = locale === "ar";
  const { name, mobile, goal, slot } = visitor;
  const msg = isAr
    ? `مرحباً مسار الأبطال، حجزت تذكرة تجربة مجانية (${pass.code}) — الاسم: ${name}، الجوال: ${mobile}، الهدف: ${goal}، الوقت المفضّل: ${slot}`
    : `Hello Masar Fitness, I booked a free trial (${pass.code}) — Name: ${name}, Mobile: ${mobile}, Goal: ${goal}, Time: ${slot}`;
  const validUntil = formatDate(pass.expiresOn, locale);
  return (
    <div className={styles.passCard} role="status" aria-live="polite">
      <strong>
        {isAr
          ? `أهلاً بك يا ${name} — تذكرتك المجانية جاهزة!`
          : `Welcome ${name} — Your Free Pass is ready!`}
      </strong>
      {pass.status === "existing" ? (
        <p data-testid="trial-existing">{labels.pass.existing}</p>
      ) : null}
      <span className={styles.passCode} dir="ltr">
        {pass.code}
      </span>
      <p data-testid="trial-valid-until">{fill(labels.pass.validUntil, { date: validUntil })}</p>
      <p>
        {isAr
          ? `أبرز هذا الرمز عند الاستقبال أو أكّد موعدك الآن عبر واتساب (${slot}).`
          : `Show this code at reception or confirm your visit via WhatsApp (${slot}).`}
      </p>
      <div className={styles.actions}>
        <WhatsappTextLink
          href={whatsappBaseHref}
          text={msg}
          className={buttonClass("whatsapp", true)}
        >
          <WhatsappMark />
          {isAr ? "تأكيد الموعد عبر واتساب" : "Confirm Visit on WhatsApp"}
        </WhatsappTextLink>
      </div>
    </div>
  );
}

/**
 * لا تذكرة: `expired` للجوال تذكرة انتهت (التجربة مرة واحدة لكل رقم)، و`unsaved` لم نحفظ الطلب فلا رمز يدّعي
 * تسجيلًا لا يجده الاستقبال. في الحالين يبقى واتساب قناة الزائر، وفي الثانية برسالة جاهزة بما كتبه.
 */
function NoPassView({
  reason,
  visitor,
  labels,
  whatsappBaseHref,
}: {
  readonly reason: "expired" | "unsaved";
  readonly visitor: TrialVisitor;
  readonly labels: TrialOutcomeLabels;
  readonly whatsappBaseHref: string;
}) {
  const button = buttonClass("whatsapp", true);
  const label = (
    <>
      <WhatsappMark />
      {labels.direct}
    </>
  );
  return (
    <div className={styles.noPass} role="status" aria-live="polite" data-testid={`trial-${reason}`}>
      <p>{reason === "unsaved" ? labels.pass.unsaved : labels.pass.expired}</p>
      <div className={styles.actions}>
        {reason === "unsaved" ? (
          <WhatsappTextLink
            href={whatsappBaseHref}
            text={fill(labels.pass.unsavedMessage, { ...visitor })}
            className={button}
          >
            {label}
          </WhatsappTextLink>
        ) : (
          <a href={whatsappBaseHref} target="_blank" rel="noreferrer" className={button}>
            {label}
          </a>
        )}
      </div>
    </div>
  );
}

/** ما يراه الزائر بعد الإرسال: تذكرته المحفوظة، أو لماذا لا تذكرة وطريق واتساب. */
export function TrialOutcomeView({
  locale,
  visitor,
  outcome,
  labels,
  whatsappBaseHref,
}: {
  readonly locale: Locale;
  readonly visitor: TrialVisitor;
  readonly outcome: SavedPass | { readonly status: "expired" | "unsaved" };
  readonly labels: TrialOutcomeLabels;
  readonly whatsappBaseHref: string;
}) {
  if ("code" in outcome) {
    return (
      <IssuedPassView
        locale={locale}
        visitor={visitor}
        pass={outcome}
        labels={labels}
        whatsappBaseHref={whatsappBaseHref}
      />
    );
  }
  return (
    <NoPassView
      reason={outcome.status}
      visitor={visitor}
      labels={labels}
      whatsappBaseHref={whatsappBaseHref}
    />
  );
}
