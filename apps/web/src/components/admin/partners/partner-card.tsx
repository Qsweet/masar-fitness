import type { AdminPartnerOfferRow, AdminPartnerRow } from "@masar/db";
import { partnerCodesPath, partnerOfferNewPath } from "@/config/admin-partners";
import type { AdminDictionary } from "@/i18n/admin";
import { fill } from "@/i18n/fill";
import { formatNumber } from "@/i18n/format";
import {
  toggleOfferStatusAction,
  togglePartnerStatusAction,
} from "@/server/admin/actions/partners";
import { alignColumns, Cell, DataTable } from "../ui/data-table";
import { Badge, ButtonLink, Card, Ltr } from "../ui/kit";
import { SubmitButton } from "../ui/submit-button";
import { PartnerAccess } from "./partner-access";
import styles from "./partners.module.css";

type Text = AdminDictionary["partners"];

const BPS_PER_PERCENT = 100;
const NUMERIC_COLUMNS = ["codes", "claims", "redeemed"];

interface OfferRowProps {
  readonly offer: AdminPartnerOfferRow;
  readonly text: Text;
  readonly canWrite: boolean;
}

function OfferActions({ offer, text }: Omit<OfferRowProps, "canWrite">) {
  const label = { offer: offer.titleAr };
  return (
    <div className={styles.actions}>
      {offer.redemptionMode === "unique_code" ? (
        <ButtonLink
          href={partnerCodesPath(offer.id)}
          variant="secondary"
          size="small"
          label={fill(text.offers.addCodesLabel, label)}
        >
          {text.offers.addCodes}
        </ButtonLink>
      ) : null}
      <form action={toggleOfferStatusAction}>
        <input type="hidden" name="offerId" value={offer.id} />
        <input type="hidden" name="nextActive" value={offer.active ? "false" : "true"} />
        <SubmitButton
          variant="ghost"
          size="small"
          label={fill(offer.active ? text.offers.pauseLabel : text.offers.resumeLabel, label)}
        >
          {offer.active ? text.offers.pause : text.offers.resume}
        </SubmitButton>
      </form>
    </div>
  );
}

function OfferRow({ offer, text, canWrite }: OfferRowProps) {
  const { columns } = text.offers;
  const hasPool = offer.redemptionMode === "unique_code";
  return (
    <tr>
      <Cell label={columns.offer} strong>
        {offer.titleAr}
        <span className={styles.sub}>{offer.benefitLabelAr}</span>
      </Cell>
      <Cell label={columns.mode}>
        {text.modes[offer.redemptionMode]}
        {offer.sharedCode === null ? null : (
          <span className={styles.sub}>
            <Ltr>{offer.sharedCode}</Ltr>
          </span>
        )}
      </Cell>
      <Cell label={columns.tier}>
        {text.tiers[offer.eligibilityTier]}
        <span className={styles.sub}>{text.quotas[offer.quotaPeriod]}</span>
      </Cell>
      <Cell label={columns.codes} align="numeric">
        {hasPool ? formatNumber(offer.availableCodesCount) : "—"}
      </Cell>
      <Cell label={columns.claims} align="numeric">
        {formatNumber(offer.totalClaimsCount)}
      </Cell>
      <Cell label={columns.redeemed} align="numeric">
        {formatNumber(offer.redeemedCount)}
      </Cell>
      <Cell label={columns.status}>
        <Badge tone={offer.active ? "success" : "neutral"}>
          {offer.active ? text.offers.active : text.offers.paused}
        </Badge>
      </Cell>
      {canWrite ? (
        <Cell label="" slot="actions">
          <OfferActions offer={offer} text={text} />
        </Cell>
      ) : null}
    </tr>
  );
}

function partnerMeta(partner: AdminPartnerRow, text: Text): string {
  const parts = [
    text.categories[partner.category],
    partner.cityAr,
    text.partner.pinStates[partner.pinState],
  ];
  if (partner.commissionBps > 0) {
    const percent = formatNumber(partner.commissionBps / BPS_PER_PERCENT);
    parts.push(fill(text.partner.commission, { percent }));
  }
  return parts.join(" · ");
}

function PartnerActions({
  partner,
  text,
}: {
  readonly partner: AdminPartnerRow;
  readonly text: Text;
}) {
  return (
    <div className={styles.actions}>
      <ButtonLink href={partnerOfferNewPath(partner.id)} variant="secondary" size="small">
        {text.partner.addOffer}
      </ButtonLink>
      <form action={togglePartnerStatusAction}>
        <input type="hidden" name="partnerId" value={partner.id} />
        <input type="hidden" name="nextActive" value={partner.active ? "false" : "true"} />
        <SubmitButton variant="ghost" size="small">
          {partner.active ? text.partner.pause : text.partner.resume}
        </SubmitButton>
      </form>
    </div>
  );
}

interface PartnerCardProps {
  readonly partner: AdminPartnerRow;
  readonly text: Text;
  readonly errors: AdminDictionary["errors"];
  /** من يملك `promotions.write` يرى الأفعال؛ القارئ يرى القائمة وحدها. */
  readonly canWrite: boolean;
  /** دخول بوابة الشريك مقفل الآن بعد محاولات خاطئة. */
  readonly locked: boolean;
}

/** بطاقة شريك: اسمه وحاله وأفعاله في الرأس، وجدول عروضه بعدّاداتها في الجسم، ثم بوابته لمن يكتب. */
export function PartnerCard({ partner, text, errors, canWrite, locked }: PartnerCardProps) {
  const badge = (
    <Badge tone={partner.active ? "success" : "neutral"}>
      {partner.active ? text.partner.active : text.partner.paused}
    </Badge>
  );
  return (
    <Card
      title={partner.nameAr}
      badge={badge}
      description={partnerMeta(partner, text)}
      action={canWrite ? <PartnerActions partner={partner} text={text} /> : undefined}
      flush
    >
      {partner.offers.length === 0 ? (
        <p className={styles.note}>{text.partner.noOffers}</p>
      ) : (
        <DataTable
          caption={fill(text.offers.caption, { partner: partner.nameAr })}
          columns={alignColumns(text.offers.columns, NUMERIC_COLUMNS)}
          {...(canWrite ? { actionsLabel: text.offers.actionsLabel } : {})}
        >
          {partner.offers.map((offer) => (
            <OfferRow key={offer.id} offer={offer} text={text} canWrite={canWrite} />
          ))}
        </DataTable>
      )}
      {canWrite ? (
        <PartnerAccess
          partnerId={partner.id}
          partnerName={partner.nameAr}
          locked={locked}
          text={text.access}
          errors={errors}
        />
      ) : null}
    </Card>
  );
}
