"use client";

import { Fragment, useEffect, useEffectEvent, useId, useRef, useState } from "react";
import type { Dictionary } from "@/i18n/dictionaries";
import { fillNodes } from "@/i18n/fill";
import { captureClickIdsAction } from "@/server/tracking/click-ids-action";
import { CONSENT_OPEN, readConsent, saveConsent } from "./consent-cookie";
import { landingSearch } from "./landing";
import { ProviderNames } from "./provider-names";
import styles from "./consent-banner.module.css";

interface ConsentBannerProps {
  readonly copy: Dictionary["consent"];
  /** أسماء الجهات المفعّلة بلا تكرار، بترتيبها. */
  readonly providers: readonly string[];
  readonly locale: string;
  readonly privacyHref: string;
}

interface Choice {
  readonly analytics: boolean;
  readonly ads: boolean;
}

const NONE: Choice = { analytics: false, ads: false };

function Category({
  label,
  hint,
  checked,
  disabled,
  onChange,
}: {
  readonly label: string;
  readonly hint: string;
  readonly checked: boolean;
  readonly disabled?: boolean;
  readonly onChange?: (checked: boolean) => void;
}) {
  const id = useId();
  return (
    <div className={styles.category}>
      <input
        id={id}
        type="checkbox"
        checked={checked}
        disabled={disabled}
        aria-describedby={`${id}-hint`}
        onChange={(event) => {
          onChange?.(event.currentTarget.checked);
        }}
      />
      <label htmlFor={id} className={styles.categoryLabel}>
        {label}
      </label>
      <span id={`${id}-hint`} className={styles.hint}>
        {hint}
      </span>
    </div>
  );
}

interface ActionsProps {
  readonly copy: Dictionary["consent"];
  readonly choice: Choice;
  readonly decide: (choice: Choice) => void;
}

/** القبول والرفض والحفظ بالشكل والعرض نفسيهما، والرفض بنقرة واحدة. */
function Actions({ copy, choice, decide }: ActionsProps) {
  const options = [
    { label: copy.acceptAll, value: { analytics: true, ads: true } },
    { label: copy.rejectAll, value: NONE },
    { label: copy.save, value: choice },
  ];
  return (
    <div className={styles.actions}>
      {options.map(({ label, value }) => (
        <button
          key={label}
          type="button"
          className={styles.decide}
          onClick={() => {
            decide(value);
          }}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

function Categories({
  copy,
  choice,
  onChange,
}: {
  readonly copy: Dictionary["consent"];
  readonly choice: Choice;
  readonly onChange: (choice: Choice) => void;
}) {
  return (
    <fieldset className={styles.categories}>
      <legend className={styles.legend}>{copy.categoriesLegend}</legend>
      <Category {...copy.categories.necessary} checked disabled />
      <Category
        {...copy.categories.analytics}
        checked={choice.analytics}
        onChange={(analytics) => {
          onChange({ ...choice, analytics });
        }}
      />
      <Category
        {...copy.categories.ads}
        checked={choice.ads}
        onChange={(ads) => {
          onChange({ ...choice, ads });
        }}
      />
    </fieldset>
  );
}

/** من يستلم البيانات بأسمائهم، ورابط سياسة الخصوصية. */
function Lead({
  text,
  providers,
  locale,
  privacy,
}: Pick<ConsentBannerProps, "providers" | "locale"> & {
  readonly text: string;
  readonly privacy: { readonly href: string; readonly label: string };
}) {
  return (
    <p className={styles.lead}>
      {fillNodes(text, {
        providers: <ProviderNames names={providers} locale={locale} />,
      }).map((node, index) => (
        <Fragment key={index}>{node}</Fragment>
      ))}{" "}
      <a href={privacy.href}>{privacy.label}</a>
    </p>
  );
}

/** يحفظ الاختيار، ومع الإعلانات يحفظ معرّفات النقر من رابط دخوله (القراران 89-4 و210). */
function persistChoice(next: Choice): void {
  saveConsent(next);
  const search = landingSearch(window.location.search);
  if (next.ads && search !== "") {
    void captureClickIdsAction(search);
  }
}

/** يستمع لرابط «إعدادات الخصوصية» في التذييل. */
function useReopen(reopen: () => void): void {
  const onReopen = useEffectEvent(reopen);
  useEffect(() => {
    const listener = () => {
      onReopen();
    };
    window.addEventListener(CONSENT_OPEN, listener);
    return () => {
      window.removeEventListener(CONSENT_OPEN, listener);
    };
  }, []);
}

/**
 * إعدادات الخصوصية (القرار 216): لا تظهر من نفسها، بل من رابط «إعدادات الخصوصية» في التذييل، وباختيار الزائر
 * الحالي. القياس يعمل ما لم يوقفه منها.
 */
export function ConsentBanner({ copy, providers, locale, privacyHref }: ConsentBannerProps) {
  const [open, setOpen] = useState(false);
  const [choice, setChoice] = useState<Choice>(NONE);
  const heading = useRef<HTMLHeadingElement>(null);
  const titleId = useId();

  useReopen(() => {
    const current = readConsent();
    setChoice(current === null ? NONE : { analytics: current.analytics, ads: current.ads });
    setOpen(true);
    window.requestAnimationFrame(() => heading.current?.focus());
  });

  if (!open) {
    return null;
  }
  return (
    <section className={styles.banner} aria-labelledby={titleId} data-testid="consent-banner">
      <h2 id={titleId} ref={heading} tabIndex={-1} className={styles.title}>
        {copy.title}
      </h2>
      <Lead
        text={copy.lead}
        providers={providers}
        locale={locale}
        privacy={{ href: privacyHref, label: copy.privacyLink }}
      />
      <Categories copy={copy} choice={choice} onChange={setChoice} />
      <Actions
        copy={copy}
        choice={choice}
        decide={(next) => {
          persistChoice(next);
          setOpen(false);
        }}
      />
    </section>
  );
}
