import { revealProps } from "@/components/motion/reveal-props";
import { SectionHead } from "@/components/ui/section-head";
import { ButtonLink } from "@/components/ui/button-link";
import { Icon, type IconName } from "@/components/ui/icon";
import { ImageTile } from "@/components/ui/image-tile";
import { CLUB_FACTS } from "@/config/club-facts";
import { PHOTOS, type PhotoKey } from "@/config/photos";
import type { Dictionary } from "@/i18n/dictionaries";
import { fill } from "@/i18n/fill";
import { cx } from "@/lib/cx";
import { FacilityList, type FacilityEntry } from "./facility-list";
import styles from "./facilities.module.css";

/** البطاقة الأولى الكبيرة تأخذ عمودين على الشاشة الواسعة */
const CARD_SIZES = "(min-width: 64rem) 25vw, (min-width: 40rem) 50vw, 100vw";
const LEAD_SIZES = "(min-width: 64rem) 50vw, 100vw";

/**
 * عرض كل مرفق بترتيب القاموس (facilities.items): صورته من النادي، وأيقونة صف المعلومات، ومرساته.
 * ‎#water‎ تشير إليها روابط المقالات، والبقية تشير إليها بطاقات الأهداف. لا صورة للجاكوزي ولا للبخار،
 * فهما مع الساونا في بطاقة الاستشفاء بصورتها، لا بطاقة بلا صورة.
 */
export const FACILITY_ANCHORS = {
  weights: "weights",
  functional: "functional",
  classes: "classes",
  water: "water",
  recovery: "recovery",
} as const;

const ITEMS: readonly { photo: PhotoKey; meta: IconName; id: string }[] = [
  { photo: "dumbbellRacks", meta: "dumbbell", id: FACILITY_ANCHORS.weights },
  { photo: "functionalFront", meta: "dumbbell", id: FACILITY_ANCHORS.functional },
  { photo: "agilityFloor", meta: "users", id: FACILITY_ANCHORS.classes },
  { photo: "pool", meta: "waves", id: FACILITY_ANCHORS.water },
  { photo: "sauna", meta: "flame", id: FACILITY_ANCHORS.recovery },
];

function PageLink({ href, label }: { readonly href: string; readonly label: string }) {
  return (
    <p className={styles.more}>
      <ButtonLink href={href} variant="outline">
        {label}
        <Icon name="arrow" />
      </ButtonLink>
    </p>
  );
}

/** البطاقات الخمس. `brief` للرئيسية: على الهاتف صورة واسم في شبكة من عمودين. */
function FacilityTiles({
  dictionary,
  brief,
}: {
  readonly dictionary: Dictionary;
  readonly brief: boolean;
}) {
  const { facilities, photos } = dictionary;
  const values = {
    min: CLUB_FACTS.poolDepthMeters.min,
    max: CLUB_FACTS.poolDepthMeters.max,
  };
  return (
    <ul className={cx(styles.grid, brief && styles.brief)} {...revealProps("stagger")}>
      {facilities.items.map((item, index) => {
        const view = ITEMS[index];
        if (view === undefined) {
          return null;
        }
        const { photo } = view;
        return (
          <ImageTile
            key={item.name}
            id={view.id}
            className={index === 0 ? styles.lead : undefined}
            photo={{ src: PHOTOS[photo], alt: photos[photo] }}
            sizes={index === 0 ? LEAD_SIZES : CARD_SIZES}
            title={item.name}
            line={fill(item.line, values)}
            meta={{ icon: view.meta, text: fill(item.meta, values) }}
            badge={facilities.included}
            compact={brief}
          />
        );
      })}
    </ul>
  );
}

/** المرافق في خمس بطاقات صور كاملة بشبكة غير متساوية: الأولى كبيرة، وكل بطاقة بشارة «ضمن الاشتراك». */
export function Facilities({
  dictionary,
  list = [],
  pageHref,
}: {
  readonly dictionary: Dictionary;
  /** قائمة المرافق المختصرة: في صفحة المرافق وحدها. */
  readonly list?: readonly FacilityEntry[];
  /** رابط صفحة المرافق في الرئيسية، ومعه مرساة «من نحن» القديمة؛ غائب في الصفحة نفسها. */
  readonly pageHref?: string;
}) {
  const { facilities } = dictionary;
  return (
    <section
      id="facilities"
      className={cx("section", "section-alt")}
      aria-labelledby="facilities-title"
    >
      <div id={pageHref === undefined ? undefined : "about"} className="container">
        <SectionHead
          id="facilities-title"
          eyebrow={pageHref === undefined ? undefined : facilities.eyebrow}
          title={facilities.title}
          lead={pageHref === undefined ? undefined : facilities.lead}
        />
        <FacilityTiles dictionary={dictionary} brief={pageHref !== undefined} />
        <FacilityList title={facilities.listTitle} entries={list} />
        {pageHref === undefined ? null : (
          <PageLink href={pageHref} label={dictionary.facilitiesPage.link} />
        )}
      </div>
    </section>
  );
}
