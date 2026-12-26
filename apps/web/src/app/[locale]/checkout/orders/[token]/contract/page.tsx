import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { SignedCopy } from "@/components/contract/signed-copy";
import styles from "@/components/pages/info-pages.module.css";
import { PageIntro } from "@/components/page-intro";
import { PageShell } from "@/components/page-shell";
import { ButtonLink, buttonClass } from "@/components/ui/button-link";
import { orderContractPath, orderPath } from "@/config/payments";
import { defaultDictionary } from "@/i18n/dictionaries";
import { isLocale, localizedPath } from "@/i18n/locales";
import { cx } from "@/lib/cx";
import { requireCheckout } from "@/server/checkout/flag";
import { checkoutMetadata } from "@/server/checkout/metadata";
import { getOrderView } from "@/server/checkout/order-view";
import { getOrderContract, isUnpaid } from "@/server/contract/signed";

type Props = PageProps<"/[locale]/checkout/orders/[token]/contract">;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  requireCheckout();
  const { locale } = await params;
  return isLocale(locale) ? checkoutMetadata(defaultDictionary(locale).contract.titles.club) : {};
}

/**
 * نسخة العميل من عقده الموقّع، برمز طلبه وبحماية صفحة الطلب نفسها: رمز غير معروف أو طلب بلا عقد ⇒ 404.
 */
export default async function SignedContractPage({ params }: Props) {
  requireCheckout();
  const { locale, token } = await params;
  const order = isLocale(locale) ? await getOrderView(token) : undefined;
  const contract = order === undefined ? null : await getOrderContract(order.id);
  if (!isLocale(locale) || order === undefined || contract === null) {
    notFound();
  }
  const { titles, copy } = defaultDictionary(locale).contract;
  return (
    <PageShell locale={locale} path={orderContractPath(token)} mobileAction={null}>
      <PageIntro title={titles[contract.brand]} lead={copy.lead} />
      <div className={cx("container", styles.body)}>
        <SignedCopy
          contract={contract}
          labels={copy}
          reference={order.reference}
          timeZone={order.timeZone}
          locale={locale}
          signedLocale={order.locale}
          unpaid={isUnpaid(order.effectiveStatus)}
          printClass={buttonClass("primary")}
        >
          <ButtonLink href={localizedPath(locale, orderPath(token))} variant="outline">
            {copy.back}
          </ButtonLink>
        </SignedCopy>
      </div>
    </PageShell>
  );
}
