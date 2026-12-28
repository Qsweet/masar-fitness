"use client";

import { Fragment, useEffect, useEffectEvent, useId, useRef, useState } from "react";
import type { Dictionary } from "@/i18n/dictionaries";
import { fillNodes } from "@/i18n/fill";
import { cx } from "@/lib/cx";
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
  /** لا موافقة صالحة على النص الحالي: يظهر عند أول زيارة. */
  readonly initiallyOpen: boolean;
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
  readonly customizing: boolean;
  readonly choice: Choice;
  readonly decide: (choice: Choice) => void;
  readonly customize: () => void;
}

/** القبول والرفض بالشكل والعرض نفسيهما وبنقرة واحدة، و«اختيار الفئات» رابط نصي يفتح الفئات ثم زر يحفظها. */
function Actions({ copy, customizing, choice, decide, customize }: ActionsProps) {
  return (
    <div className={styles.actions}>
      <button
        type="button"
        className={styles.decide}
        onClick={() => {
          decide({ analytics: true, ads: true });
        }}
      >
        {copy.acceptAll}
      </button>
      <button
        type="button"
        className={styles.decide}
        onClick={() => {
          decide(NONE);
        }}
      >
        {copy.rejectAll}
      </button>
      <button
        type="button"
        className={customizing ? styles.decide : styles.customize}
        onClick={() => {
          if (customizing) {
            decide(choice);
          } else {
            customize();
          }
        }}
      >
        {customizing ? copy.save : copy.customize}
      </button>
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

/** سطر الشريط: من يستلم البيانات بأسمائهم، ورابط سياسة الخصوصية. */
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
 * شريط الموافقة (ADMIN_A5_TRACKING §3، القرار 175): سطر قصير وزران بالوزن نفسه، والرفض بنقرة كالقبول، ولا
 * خانة مختارة مسبقًا. النص الكامل والفئات بعد «اختيار الفئات».
 * يُفتح من رابط «إعدادات الخصوصية» في التذييل في أي وقت، باختيار الزائر الحالي.
 */
export function ConsentBanner({
  copy,
  providers,
  locale,
  privacyHref,
  initiallyOpen,
}: ConsentBannerProps) {
  const [open, setOpen] = useState(initiallyOpen);
  const [customizing, setCustomizing] = useState(false);
  const [choice, setChoice] = useState<Choice>(NONE);
  const heading = useRef<HTMLHeadingElement>(null);
  const titleId = useId();

  useReopen(() => {
    const current = readConsent();
    setChoice(current === null ? NONE : { analytics: current.analytics, ads: current.ads });
    setCustomizing(true);
    setOpen(true);
    window.requestAnimationFrame(() => heading.current?.focus());
  });

  if (!open) {
    return null;
  }
  const decide = (next: Choice) => {
    persistChoice(next);
    setOpen(false);
  };
  return (
    <section
      className={cx(styles.banner, customizing && styles.expanded)}
      aria-labelledby={titleId}
      data-testid="consent-banner"
    >
      <h2
        id={titleId}
        ref={heading}
        tabIndex={-1}
        className={customizing ? styles.title : "sr-only"}
      >
        {copy.title}
      </h2>
      <Lead
        text={customizing ? copy.lead : copy.short}
        providers={providers}
        locale={locale}
        privacy={{ href: privacyHref, label: copy.privacyLink }}
      />
      {customizing ? <Categories copy={copy} choice={choice} onChange={setChoice} /> : null}
      <Actions
        copy={copy}
        customizing={customizing}
        choice={choice}
        decide={decide}
        customize={() => {
          setCustomizing(true);
        }}
      />
    </section>
  );
}
