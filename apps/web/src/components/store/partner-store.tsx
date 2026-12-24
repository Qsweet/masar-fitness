"use client";

import Image from "next/image";
import { useState, useTransition } from "react";
import type { PartnerCategory } from "@masar/domain";
import { buttonClass } from "@/components/ui/button-link";
import { claimStorePerkAction, type ClaimStorePerkOutcome } from "@/server/store/actions";
import { STORE_CATEGORY_LABELS, type StoreOfferCardItem } from "./store-offer";
import styles from "./partner-store.module.css";

type CategoryFilter = "all" | PartnerCategory;

const CATEGORIES: readonly CategoryFilter[] = [
  "all",
  "meals",
  "nutrition",
  "recovery",
  "coffee",
  "labs",
  "apparel",
];

function drawerNoteText(
  pending: boolean,
  outcome: ClaimStorePerkOutcome | null,
  isArabic: boolean,
): string {
  if (pending) {
    return isArabic
      ? "جارٍ التحقق من أهليتك وإصدار القسيمة..."
      : "Verifying membership and issuing voucher...";
  }
  if (outcome !== null) return outcome.message;
  return isArabic
    ? "تُفتح الأكواد الحقيقية وقسائم QR الحية تلقائيًا عند تسجيل الدخول بعضوية مسار الأبطال أو يلا ستارت."
    : "Live codes and single-use QR vouchers unlock automatically with an active Masar or Yalla Start membership.";
}

function ClaimDrawer({
  offer,
  isArabic,
  outcome,
  pending,
}: {
  readonly offer: StoreOfferCardItem;
  readonly isArabic: boolean;
  readonly outcome: ClaimStorePerkOutcome | null;
  readonly pending: boolean;
}) {
  const isQr = offer.redemptionMode === "qr_voucher";
  const label = isQr
    ? isArabic
      ? "قسيمة فرع فورية (QR للأعضاء النشطين)"
      : "In-Store QR Voucher (Active Members)"
    : isArabic
      ? "كود الخصم الحصري للأعضاء النشطين"
      : "Exclusive Active Member Code";
  const liveCode = outcome?.ok === true ? (outcome.qrToken ?? outcome.code) : null;
  return (
    <div className={styles.claimDrawer}>
      <span className={styles.drawerLabel}>{label}</span>
      {liveCode === null ? null : (
        <code className={styles.codeBox} dir="ltr">
          {liveCode}
        </code>
      )}
      <p className={styles.drawerNote}>{drawerNoteText(pending, outcome, isArabic)}</p>
    </div>
  );
}

function OfferCard({
  offer,
  isArabic,
  selected,
  outcome,
  pending,
  onSelect,
}: {
  readonly offer: StoreOfferCardItem;
  readonly isArabic: boolean;
  readonly selected: boolean;
  readonly outcome: ClaimStorePerkOutcome | null;
  readonly pending: boolean;
  readonly onSelect: () => void;
}) {
  const btnText = selected
    ? isArabic
      ? "إخفاء التفاصيل"
      : "Hide Details"
    : isArabic
      ? "احصل على الميزة"
      : "Claim Perk";
  return (
    <article className={selected ? styles.cardActive : styles.card}>
      <div className={styles.mediaWrap}>
        <Image
          src={offer.imageSrc}
          alt={offer.title}
          fill
          sizes="(max-width: 704px) 92vw, (max-width: 1088px) 46vw, 31vw"
          className={styles.mediaImg}
        />
        <span className={styles.mediaScrim} aria-hidden="true" />
        <div className={styles.mediaOverlay}>
          <span className={offer.isFreeGift ? styles.badgeFree : styles.badgeGold}>
            {offer.benefitLabel}
          </span>
          <span className={styles.eligTag}>{offer.eligibilityLabel}</span>
        </div>
      </div>
      <div className={styles.cardInner}>
        <div className={styles.cardBody}>
          <span className={styles.partnerName}>
            {offer.partnerName} · {offer.city}
          </span>
          <h3 className={styles.cardTitle}>{offer.title}</h3>
          <p className={styles.cardSub}>{offer.subtitle}</p>
        </div>
        <button type="button" className={styles.claimBtn} onClick={onSelect}>
          {btnText}
        </button>
        {selected ? (
          <ClaimDrawer offer={offer} isArabic={isArabic} outcome={outcome} pending={pending} />
        ) : null}
      </div>
    </article>
  );
}

function PartnerJoinBanner({
  isArabic,
  membershipsHref,
  partnerPortalHref,
}: {
  readonly isArabic: boolean;
  /** زر «اشترك لفتح المزايا» لا يُعرض ولا مزية مفعّلة */
  readonly membershipsHref: string | null;
  readonly partnerPortalHref: string;
}) {
  return (
    <aside className={styles.partnerBanner}>
      <div>
        <h2>
          {isArabic
            ? "هل تمثّل مطعمًا صحيًا أو متجرًا أو عيادة في السعودية؟"
            : "Represent a healthy restaurant, clinic, or sports brand in KSA?"}
        </h2>
        <p>
          {isArabic
            ? "انضم لشبكة شركاء مسار الأبطال وتابع مبيعات وزيارات الأعضاء لحظة بلحظة من بوابة الشركاء."
            : "Join Masar Partner Network and track real member redemptions and GMV live."}
        </p>
      </div>
      <div className={styles.bannerActions}>
        {membershipsHref === null ? null : (
          <a href={membershipsHref} className={buttonClass("primary")}>
            {isArabic ? "اشترك لفتح كل المزايا" : "Join to Unlock All Perks"}
          </a>
        )}
        <a href={partnerPortalHref} className={buttonClass("outline")}>
          {isArabic ? "بوابة الشركاء" : "Partner Portal"}
        </a>
      </div>
    </aside>
  );
}

function CategoryTabs({
  category,
  isArabic,
  onChange,
}: {
  readonly category: CategoryFilter;
  readonly isArabic: boolean;
  readonly onChange: (cat: CategoryFilter) => void;
}) {
  return (
    <div
      className={styles.filterBar}
      role="tablist"
      aria-label={isArabic ? "تصنيفات الشركاء" : "Categories"}
    >
      {CATEGORIES.map((cat) => (
        <button
          key={cat}
          type="button"
          role="tab"
          aria-selected={category === cat}
          className={category === cat ? styles.pillActive : styles.pill}
          onClick={() => {
            onChange(cat);
          }}
        >
          {isArabic ? STORE_CATEGORY_LABELS[cat].ar : STORE_CATEGORY_LABELS[cat].en}
        </button>
      ))}
    </div>
  );
}

/**
 * متجر ومزايا مسار (`/store`): يعرض شراكات المطاعم والمكملات والاستشفاء والمقاهي
 * بتصنيفات فورية ومغناطيس تحويل لغير المشتركين.
 */
export function PartnerStore({
  offers,
  isArabic,
  membershipsHref,
  partnerPortalHref,
}: {
  readonly offers: readonly StoreOfferCardItem[];
  readonly isArabic: boolean;
  readonly membershipsHref: string;
  readonly partnerPortalHref: string;
}) {
  const [category, setCategory] = useState<CategoryFilter>("all");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [outcomes, setOutcomes] = useState<Readonly<Record<string, ClaimStorePerkOutcome>>>({});
  const [pending, startTransition] = useTransition();
  const visible = category === "all" ? offers : offers.filter((o) => o.category === category);

  function handleSelect(offer: StoreOfferCardItem): void {
    if (selectedId === offer.id) {
      setSelectedId(null);
      return;
    }
    setSelectedId(offer.id);
    if (outcomes[offer.id] === undefined) {
      startTransition(async () => {
        const res = await claimStorePerkAction(offer.id, isArabic);
        setOutcomes((prev) => ({ ...prev, [offer.id]: res }));
      });
    }
  }

  return (
    <div className={styles.wrap}>
      {offers.length === 0 ? null : (
        <>
          <CategoryTabs category={category} isArabic={isArabic} onChange={setCategory} />
          <div className={styles.grid}>
            {visible.map((offer) => (
              <OfferCard
                key={offer.id}
                offer={offer}
                isArabic={isArabic}
                selected={selectedId === offer.id}
                outcome={outcomes[offer.id] ?? null}
                pending={pending && selectedId === offer.id}
                onSelect={() => {
                  handleSelect(offer);
                }}
              />
            ))}
          </div>
        </>
      )}
      <PartnerJoinBanner
        isArabic={isArabic}
        membershipsHref={offers.length === 0 ? null : membershipsHref}
        partnerPortalHref={partnerPortalHref}
      />
    </div>
  );
}
