"use client";

import { useId, useRef, useState, type SubmitEvent } from "react";
import { buttonClass } from "@/components/ui/button-link";
import { newEventId, track } from "@/components/tracking/track";
import { Icon } from "@/components/ui/icon";
import {
  CONTACT_SAVE_TIMEOUT_MS,
  LEAD_MAX_MESSAGE as MAX_MESSAGE,
  LEAD_MAX_MOBILE as MAX_MOBILE,
  LEAD_MAX_NAME as MAX_NAME,
} from "@/config/leads";
import type { Dictionary } from "@/i18n/dictionaries";
import type { Locale } from "@/i18n/locales";
import { visibleName } from "@/lib/visible-name";
import { saveContactLeadAction } from "@/server/leads/actions";
import { composeMessage, contactLeadPayload } from "./contact-message";
import styles from "./contact.module.css";

const MESSAGE_ROWS = 4;

interface ContactFormProps {
  readonly locale: Locale;
  readonly copy: Dictionary["contact"];
  /** رقم واتساب النادي بلا رموز (wa.me) */
  readonly whatsappNumber: string;
  /** رابط واتساب برسالة عامة: البديل الظاهر دائمًا، ووحيدًا بلا JavaScript */
  readonly fallbackHref: string;
}

/** الحقول: الاسم والجوال (اختياري)، والاهتمام، والرسالة (اختيارية). */
function Fields({ copy }: Pick<ContactFormProps, "copy">) {
  return (
    <>
      <div className={styles.row}>
        <label className={styles.field}>
          <span>{copy.name}</span>
          <input name="name" required autoComplete="name" maxLength={MAX_NAME} />
        </label>
        <label className={styles.field}>
          <span>
            {copy.mobile} <span className={styles.optional}>{copy.optional}</span>
          </span>
          <input
            name="mobile"
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            maxLength={MAX_MOBILE}
            dir="ltr"
          />
        </label>
      </div>
      <label className={styles.field}>
        <span>{copy.interest}</span>
        <select name="interest" required defaultValue="">
          <option value="" disabled>
            {copy.choose}
          </option>
          {Object.entries(copy.interests).map(([key, label]) => (
            <option key={key} value={key}>
              {label}
            </option>
          ))}
        </select>
      </label>
      <label className={styles.field}>
        <span>
          {copy.message} <span className={styles.optional}>{copy.optional}</span>
        </span>
        <textarea name="message" rows={MESSAGE_ROWS} maxLength={MAX_MESSAGE} />
      </label>
    </>
  );
}

/**
 * يحفظ الاستفسار في الخادم قبل فتح واتساب (القرار 162)، بمهلة: فشل الحفظ أو تأخره لا يحجز الزائر، فواتساب
 * قناته الأساسية. لا يرمي أبدًا.
 */
async function saveBeforeRedirect(payload: Readonly<Record<string, string>>): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<void>((resolve) => {
    timer = setTimeout(resolve, CONTACT_SAVE_TIMEOUT_MS);
  });
  try {
    await Promise.race([saveContactLeadAction(payload), timeout]);
  } catch {
    // الزائر يكمل إلى واتساب؛ العطل يسجّله الخادم إن بلغه الطلب
  } finally {
    clearTimeout(timer);
  }
}

/** اسم كله محارف لا تُرى: يُفرَّغ الحقل فيقول المتصفح رسالة `required` نفسها. true: لا إرسال. */
function rejectUnseenName(form: HTMLFormElement): boolean {
  const input = form.elements.namedItem("name");
  if (!(input instanceof HTMLInputElement) || visibleName(input.value) !== "") {
    return false;
  }
  input.value = "";
  form.reportValidity();
  return true;
}

/**
 * نموذج الاستفسار: ما يكتبه الزائر يُحفظ عندنا لمتابعة طلبه (القرار 162) ولا يُرسل لطرف ثالث، ثم يُفتح
 * واتساب برسالة جاهزة يرسلها بنفسه. ‎method="dialog"‎ خارج نافذة حوار لا يرسل شيئًا، فبلا JavaScript لا
 * تذهب البيانات إلى أي عنوان، ويبقى رابط واتساب المباشر تحته.
 */
export function ContactForm({ locale, copy, whatsappNumber, fallbackHref }: ContactFormProps) {
  const id = useId();
  const [pending, setPending] = useState(false);
  /** ضغطة ثانية أثناء الحفظ لا تحفظ صفًّا ثانيًا: المرجع يسبق إعادة الرسم التي تعطّل الزر. */
  const submitting = useRef(false);

  async function onSubmit(event: SubmitEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    const form = event.currentTarget;
    if (rejectUnseenName(form) || submitting.current) {
      return;
    }
    submitting.current = true;
    setPending(true);
    const data = new FormData(form);
    const text = composeMessage(data, copy);
    // نوع الاهتمام وحده (قائمة مغلقة)، لا شيء مما كُتب: يُرسل فقط إن وافق الزائر وفُعّلت منصة
    const interest = data.get("interest");
    track("generate_lead", {
      eventId: newEventId(),
      ...(typeof interest === "string" && Object.hasOwn(copy.interests, interest)
        ? { interest }
        : {}),
    });
    // القياس لا يحمل شيئًا مما يُحفظ: الاسم والجوال والرسالة للخادم وحده
    await saveBeforeRedirect(contactLeadPayload(data, locale));
    window.location.assign(`https://wa.me/${whatsappNumber}?text=${encodeURIComponent(text)}`);
    // الرجوع من واتساب إلى الصفحة نفسها (سجل المتصفح) يجد الزر صالحًا
    submitting.current = false;
    setPending(false);
  }

  return (
    <form
      method="dialog"
      className={styles.form}
      onSubmit={(event) => void onSubmit(event)}
      aria-labelledby={`${id}-title`}
    >
      <h3 id={`${id}-title`} className="title-block">
        {copy.formTitle}
      </h3>
      <Fields copy={copy} />
      <p id={`${id}-privacy`} className={styles.privacy}>
        {copy.privacy}
      </p>
      <button
        type="submit"
        className={buttonClass("whatsapp", true)}
        disabled={pending}
        aria-describedby={`${id}-privacy`}
      >
        <Icon name="whatsapp" />
        {copy.submit}
      </button>
      <p className={styles.fallback}>
        <a href={fallbackHref} rel="noopener noreferrer">
          {copy.direct}
        </a>
      </p>
    </form>
  );
}
