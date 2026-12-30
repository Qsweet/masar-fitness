import { revealProps } from "@/components/motion/reveal-props";
import Image from "next/image";
import Link from "next/link";
import { PROGRAM_LOOK, PROGRAM_PHOTOS } from "@/components/home/services";
import { FaqList } from "@/components/home/faq";
import { CoachCards } from "@/components/services/coach-cards";
import { toPackageCards } from "@/components/services/package-view";
import { ServicePackages } from "@/components/services/service-packages";
import { ButtonLink } from "@/components/ui/button-link";
import { Icon } from "@/components/ui/icon";
import { CLUB_FACTS } from "@/config/club-facts";
import { PHOTOS } from "@/config/photos";
import { articlePath, ROUTES } from "@/config/routes";
import type { programGuides } from "@/content/blog/visibility";
import type { Dictionary } from "@/i18n/dictionaries";
import { fill } from "@/i18n/fill";
import { localizedPath, type Locale } from "@/i18n/locales";
import { cx } from "@/lib/cx";
import { softPlaceholder } from "@/lib/soft-placeholder";
import type { ProgramOffer } from "@/server/services/offerings";
import type { ProgramPageView } from "./program-view";
import styles from "./info-pages.module.css";

interface ProgramBodyProps {
  readonly view: ProgramPageView;
  readonly guides: ReturnType<typeof programGuides>;
  readonly locale: Locale;
  readonly dictionary: Dictionary;
  /** باقات البرنامج حين تُباع من الموقع (القرار 181)؛ null ⇒ الصفحة كما كانت بزر واتساب. */
  readonly offer: ProgramOffer | null;
}

function Includes({ view, dictionary }: ProgramBodyProps) {
  if (view.points.length === 0) {
    return null;
  }
  return (
    <section className={styles.card} data-testid="program-points">
      <h2>{dictionary.programs.includesTitle}</h2>
      <ul className={styles.points}>
        {view.points.map((point, index) => (
          <li key={index}>
            <Icon name="check" />
            <span>{point}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** السعر والحجز: لا رقم معروض؛ السعر عند التواصل، وزر واتساب برسالة تسمّي البرنامج. */
function Booking({ view, dictionary }: ProgramBodyProps) {
  const text = dictionary.programs;
  return (
    <section className={styles.card} data-testid="program-price">
      <h2>{text.priceTitle}</h2>
      <p>{text.priceOnRequest}</p>
      <div className={styles.actions}>
        <ButtonLink href={view.askHref} external>
          {text.ask}
        </ButtonLink>
      </div>
    </section>
  );
}

/** صور المكان وسطره من الحقائق المؤكدة. */
function Gallery({ view, dictionary }: ProgramBodyProps) {
  const photos = PROGRAM_PHOTOS[view.id]?.gallery ?? [];
  if (photos.length === 0) {
    return null;
  }
  const { galleryTitle, galleryLead } = dictionary.programs;
  return (
    <section aria-labelledby="program-gallery" className={styles.block} data-testid="gallery">
      <h2 id="program-gallery">{galleryTitle}</h2>
      <p>{fill(galleryLead, CLUB_FACTS.poolDepthMeters)}</p>
      <ul className={styles.gallery}>
        {photos.map((key) => (
          <li key={key} className={styles.media}>
            <Image
              src={PHOTOS[key]}
              alt={dictionary.photos[key]}
              fill
              placeholder={softPlaceholder(PHOTOS[key])}
              sizes="(min-width: 44rem) 50vw, 100vw"
            />
          </li>
        ))}
      </ul>
    </section>
  );
}

/** كيف تبدأ: ثلاث خطوات مرقمة، عبر واتساب حتى تُباع الباقات في الموقع. */
function Steps({ dictionary, offer }: Pick<ProgramBodyProps, "dictionary" | "offer">) {
  const { stepsTitle } = dictionary.programs;
  const steps = offer === null ? dictionary.programs.steps : dictionary.serviceSales.offer.steps;
  return (
    <section aria-labelledby="program-steps" className={styles.block}>
      <h2 id="program-steps">{stepsTitle}</h2>
      <ol className={styles.steps}>
        {steps.map((step) => (
          <li key={step.title}>
            <strong>{step.title}</strong>
            <span>{step.line}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}

function Questions({ view, dictionary }: ProgramBodyProps) {
  return (
    <section aria-labelledby="program-faq" className={styles.block} data-testid="program-faq">
      <h2 id="program-faq">{dictionary.programs.faqTitle}</h2>
      <FaqList entries={view.questions} />
    </section>
  );
}

/** الباقات المعروضة للبيع ثم مدربوها. */
function Offer({ offer, locale, dictionary }: ProgramBodyProps & { readonly offer: ProgramOffer }) {
  const text = dictionary.serviceSales.offer;
  return (
    <>
      <ServicePackages
        cards={toPackageCards(offer.offerings, offer.viewer, locale)}
        text={text}
        locale={locale}
      />
      <CoachCards
        coaches={offer.coaches}
        nextSlots={offer.nextSlots}
        dayTime={dictionary.serviceSales.booking.dayTime}
        text={text}
        locale={locale}
      />
    </>
  );
}

/** ختام الصفحة: الفعل نفسه، ثم المرافق والموقع. */
function Closing({ view, locale, dictionary }: ProgramBodyProps) {
  return (
    <div className={styles.closingRow}>
      <ButtonLink href={view.askHref} external>
        {dictionary.programs.ask}
      </ButtonLink>
      <Link href={localizedPath(locale, ROUTES.facilities)} className={styles.textLink}>
        {dictionary.facilitiesPage.link}
      </Link>
      <Link href={localizedPath(locale, ROUTES.location)} className={styles.textLink}>
        {dictionary.programs.locationLink}
      </Link>
    </div>
  );
}

/** أقرب مقال للبرنامج بخلاصته، واحد لا قائمة. لا مقال ⇒ لا قسم. */
function Guides({ guides, locale, dictionary }: ProgramBodyProps) {
  if (guides.length === 0) {
    return null;
  }
  return (
    <section aria-labelledby="program-guides" className={styles.block} data-testid="program-guides">
      <h2 id="program-guides">{dictionary.programs.guidesTitle}</h2>
      <ul className={styles.cards}>
        {guides.slice(0, 1).map(({ slug, translation }) => (
          <li key={slug} className={styles.card}>
            <h3>
              <Link href={localizedPath(locale, articlePath(slug))} className={styles.textLink}>
                {translation.title}
              </Link>
            </h3>
            <p>{translation.summary ?? translation.description}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}

/**
 * جسم صفحة البرنامج (القرار 175): التنبيه، الصورة والسعر والحجز، ماذا يشمل حين يؤكده المالك، كيف تبدأ،
 * الأسئلة، مقال واحد، ثم الفعل نفسه. والباقات ومدربوها
 * تحل محل بطاقة السعر عند التواصل حين تُباع من الموقع (القرار 181).
 */
export function ProgramBody(props: ProgramBodyProps) {
  const { view, dictionary, offer } = props;
  const look = PROGRAM_LOOK[view.id];
  return (
    <div className={cx("container", styles.body)}>
      {view.note === "" ? null : (
        <p className={cx(styles.note, styles.narrow)} data-testid="program-note">
          {view.note}
        </p>
      )}
      {offer === null ? null : <Offer {...props} offer={offer} />}
      <div className={styles.cards} {...revealProps("stagger")}>
        {offer === null ? (
          <>
            {PROGRAM_PHOTOS[view.id] === undefined ? (
              <div className={styles.media}>
                <Image
                  src={PHOTOS[look.photo]}
                  alt={dictionary.photos[look.photo]}
                  fill
                  placeholder={softPlaceholder(PHOTOS[look.photo])}
                  sizes="(min-width: 64rem) 40vw, 100vw"
                />
              </div>
            ) : null}
            <Booking {...props} />
          </>
        ) : null}
        <Includes {...props} />
      </div>
      <Gallery {...props} />
      <Steps dictionary={dictionary} offer={offer} />
      <Questions {...props} />
      <Guides {...props} />
      <Closing {...props} />
    </div>
  );
}
