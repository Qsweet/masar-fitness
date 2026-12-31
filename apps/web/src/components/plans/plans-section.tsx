import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";
import { ButtonLink } from "@/components/ui/button-link";
import { Icon } from "@/components/ui/icon";
import { SectionHead } from "@/components/ui/section-head";
import { whatsappUrl, type ClubContact } from "@/content/site/club-links";
import { CLUB_FACTS } from "@/config/club-facts";
import { PHOTOS } from "@/config/photos";
import { ROUTES } from "@/config/routes";
import { countText } from "@/i18n/count";
import type { Dictionary } from "@/i18n/dictionaries";
import { fill } from "@/i18n/fill";
import { localizedPath, type Locale } from "@/i18n/locales";
import { cx } from "@/lib/cx";
import { softPlaceholder } from "@/lib/soft-placeholder";
import { planGridLabels } from "./grid-labels";
import { PlanGrid } from "./plan-grid";
import { initialPlanSlug, type PlanView } from "./plan-view";
import styles from "./plans-section.module.css";

interface PlansSectionProps {
  readonly plans: readonly PlanView[];
  readonly locale: Locale;
  readonly dictionary: Dictionary;
  /** إعداد التواصل المنشور: واتساب النادي في زر المحادثة والحالة الفارغة. */
  readonly contact: ClubContact;
  /** رابط صفحة العضويات من الرئيسية، ونصه حين فيها مدد أقصر لا تظهر هنا؛ غائب في الصفحة نفسها. */
  readonly more?: "all" | "shorter";
  /** سطر «الاشتراكات» فوق العنوان؛ يُسقط في صفحة الاشتراكات حيث رأس الصفحة يقوله. */
  readonly showEyebrow?: boolean;
  /** صورة الأجهزة خلف الرأس؛ تُسقط حيث فوق القسم رأس مصوَّر (صفحة الاشتراكات). */
  readonly backdrop?: boolean;
  /** ما يلي الشبكة داخل القسم نفسه (عرض الأصدقاء). */
  readonly children?: ReactNode;
}

/** لا اشتراكات معروضة: نوجّه الزائر لقناة تعمل بدل قائمة فارغة. */
function EmptyPlans({
  dictionary,
  chatHref,
}: {
  readonly dictionary: Dictionary;
  readonly chatHref: string;
}) {
  return (
    <div className={styles.empty}>
      <p className="title-block">{dictionary.plans.emptyTitle}</p>
      <p className="muted">{dictionary.plans.emptyLead}</p>
      <ButtonLink href={chatHref} external>
        {dictionary.plans.emptyAction}
      </ButtonLink>
    </div>
  );
}

/**
 * ما يشمله كل اشتراك مرة واحدة تحت الشبكة لا في كل بطاقة (القرار 175). «يشمل جميع المرافق» وعد: بين عدة
 * اشتراكات لا يُكتب إلا حين تتطابق مزاياها (محسوب على الخادم).
 */
function SharedPerks({ plans, dictionary }: Pick<PlansSectionProps, "plans" | "dictionary">) {
  const { plans: copy, days } = dictionary;
  const includesAll = plans.length === 1 || plans.every((plan) => plan.benefitsShared);
  const perks = [
    ...(includesAll ? [copy.includesAll] : []),
    fill(copy.freezeShared, { days: countText(CLUB_FACTS.freezeDaysPerPaidMonth, days) }),
    copy.startsOnPayment,
  ];
  return (
    <ul id="compare" className={styles.perks}>
      {perks.map((perk) => (
        <li key={perk}>
          <Icon name="check" />
          {perk}
        </li>
      ))}
    </ul>
  );
}

/**
 * قسم الاشتراكات (#plans): رأس القسم ثم مبدّل المدة وشبكة البطاقات (القرار 137)، بالشكل نفسه في كل
 * صفحة. خلف الرأس صورة الأجهزة الصفراء تتلاشى إلى الأسود قبل البطاقات (زخرفية، alt فارغ).
 */
export function PlansSection(props: PlansSectionProps) {
  const { plans, locale, dictionary, more } = props;
  const { showEyebrow = true, backdrop = true } = props;
  const direct = plans.some(({ directText }) => directText !== undefined);
  const initialSlug = initialPlanSlug(plans);
  const chatHref = whatsappUrl(props.contact, dictionary.location.whatsappMessage);
  return (
    <section id="plans" className={cx("section", styles.plans)} aria-labelledby="plans-title">
      {backdrop ? (
        <Image
          className={styles.backdrop}
          src={PHOTOS.machinesTurf}
          alt=""
          placeholder={softPlaceholder(PHOTOS.machinesTurf)}
          sizes="100vw"
        />
      ) : null}
      <div className={cx("container", styles.inner)}>
        <SectionHead
          id="plans-title"
          eyebrow={showEyebrow ? dictionary.plans.eyebrow : undefined}
          title={dictionary.plans.title}
          lead={direct ? dictionary.plans.leadInstallments : dictionary.plans.lead}
        />
        {initialSlug === undefined ? (
          <EmptyPlans dictionary={dictionary} chatHref={chatHref} />
        ) : (
          <>
            <PlanGrid
              initialSlug={initialSlug}
              plans={plans}
              labels={planGridLabels(dictionary.plans, more === undefined)}
              planLabels={dictionary.plan}
            />
            <SharedPerks plans={plans} dictionary={dictionary} />
            {more === undefined ? null : (
              <p className={styles.more}>
                <Link href={localizedPath(locale, ROUTES.memberships)}>
                  {more === "shorter" ? dictionary.plans.allWithShorter : dictionary.plans.all}
                </Link>
              </p>
            )}
          </>
        )}
        {props.children}
      </div>
    </section>
  );
}
