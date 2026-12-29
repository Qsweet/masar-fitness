import Link from "next/link";
import type { ReactNode } from "react";
import { MAIN_CONTENT_ID } from "@/components/main-content-id";
import { PrivacySettingsButton } from "@/components/tracking/privacy-settings-button";
import { Icon } from "@/components/ui/icon";
import { Logo } from "@/components/ui/logo";
import { ROUTES } from "@/config/routes";
import { whatsappUrl } from "@/content/site/club-links";
import { localizedPath, type Locale } from "@/i18n/locales";
import { agreementLinks } from "@/server/checkout/agreement";
import { getSiteContent } from "@/server/content/site-content";
import { pageTracking } from "@/server/tracking/page-tracking";
import styles from "./checkout-shell.module.css";

interface CheckoutShellProps {
  readonly locale: Locale;
  readonly children: ReactNode;
}

interface LegalLink {
  readonly href: string;
  readonly label: string;
}

/**
 * إطار صفحة الدفع (القرار 176): مغلق على هدفه. الشعار، ورابط مساعدة صغير إلى واتساب النادي، ثم المحتوى،
 * ثم الروابط القانونية الموجودة فعلًا (الخصوصية دائمًا، والشروط والاسترجاع بعد نشرهما). بلا قائمة ولا
 * تذييل الموقع ولا شريط تبويب ولا زر محادثة عائم. الوسوم من تخطيط اللغة، ومعها زر إيقافها.
 */
export async function CheckoutShell({ locale, children }: CheckoutShellProps) {
  const { dictionary, settings } = await getSiteContent(locale);
  const { agreement } = dictionary.checkout.form;
  const published = agreementLinks(settings, locale);
  const legal: LegalLink[] = [
    ...(published === null
      ? []
      : [
          { href: published.terms, label: agreement.terms },
          { href: published.returns, label: agreement.returns },
        ]),
    { href: localizedPath(locale, ROUTES.privacy), label: agreement.privacy },
  ];
  return (
    <>
      <header className={styles.header}>
        <div className={styles.inner}>
          <Link href={localizedPath(locale)} className={styles.brand}>
            <Logo
              variant="lockup"
              height="var(--logo-height)"
              alt={dictionary.club.logoAlt}
              preload
            />
          </Link>
          <a
            href={whatsappUrl(settings["club.contact"], dictionary.cart.helpMessage)}
            rel="noopener noreferrer"
            aria-label={dictionary.cart.help}
            className={styles.help}
            data-testid="checkout-help"
          >
            <Icon name="whatsapp" />
            {dictionary.checkout.help}
          </a>
        </div>
      </header>
      <main id={MAIN_CONTENT_ID}>{children}</main>
      <footer className={styles.footer}>
        <ul className={styles.legal}>
          {legal.map((link) => (
            <li key={link.href}>
              <a href={link.href} target="_blank" rel="noopener">
                {link.label}
              </a>
            </li>
          ))}
          {(await pageTracking()) === null ? null : (
            <li>
              <PrivacySettingsButton
                label={dictionary.consent.settingsLink}
                className={styles.settings}
              />
            </li>
          )}
        </ul>
      </footer>
    </>
  );
}
