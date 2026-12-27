import type { ProgramId } from "@masar/domain";
import { serviceView } from "@/components/home/services-view";
import { ButtonLink } from "@/components/ui/button-link";
import { ONLINE_PATH } from "@/config/routes";
import type { RecommendationTarget } from "@/content/blog/recommendation";
import type { Dictionary } from "@/i18n/dictionaries";
import type { Locale } from "@/i18n/locales";
import { getSiteContent } from "@/server/content/site-content";
import { onlineLinkVisible } from "@/server/online/config";
import { MembershipRecommendation } from "./membership-recommendation";
import styles from "./membership-recommendation.module.css";

interface Props {
  readonly locale: Locale;
  readonly dictionary: Dictionary;
}

/** برنامج من برامج النادي: اسمه ووصفه وتنبيهه من اللوحة، ولا سعر (السعر عند التواصل، القرار 99). */
async function ProgramRecommendation({
  locale,
  dictionary,
  program,
}: Props & { readonly program: ProgramId }) {
  const { settings } = await getSiteContent(locale);
  const view = serviceView(program, { dictionary, settings, locale });
  const { blog } = dictionary;
  return (
    <aside className={styles.box} aria-label={blog.programLabel}>
      <p className={styles.label}>{blog.programLabel}</p>
      <p className={styles.title}>{view.name}</p>
      <p className={styles.detail}>{view.line}</p>
      {view.note === "" ? null : <p className={styles.detail}>{view.note}</p>}
      <div className={styles.action}>
        <ButtonLink href={view.href} variant="primary">
          {blog.programAction}
        </ButtonLink>
        <a href={view.askHref} className={styles.ask} rel="noopener noreferrer">
          {blog.programAsk}
        </a>
      </div>
    </aside>
  );
}

/** منصة يلا ستارت: لا شيء يُعرض وهي مغلقة أو مخفية من موقع النادي. صفحتها عربية بمسار واحد. */
function OnlineRecommendation({ dictionary }: Pick<Props, "dictionary">) {
  if (!onlineLinkVisible()) {
    return null;
  }
  const { blog } = dictionary;
  return (
    <aside className={styles.box} aria-label={blog.onlineLabel}>
      <p className={styles.label}>{blog.onlineLabel}</p>
      <p className={styles.title}>{blog.onlineTitle}</p>
      <p className={styles.detail}>{blog.onlineLine}</p>
      <div className={styles.action}>
        <ButtonLink href={ONLINE_PATH} variant="primary">
          {blog.onlineAction}
        </ButtonLink>
      </div>
    </aside>
  );
}

/** توصية المقال بما رُبط به (القرار 151): داخل النص وفي آخره. */
export function Recommendation({
  target,
  ...props
}: Props & { readonly target: RecommendationTarget }) {
  if (target.kind === "memberships") {
    return <MembershipRecommendation {...props} planSlug={target.plan} />;
  }
  if (target.kind === "online") {
    return <OnlineRecommendation dictionary={props.dictionary} />;
  }
  return <ProgramRecommendation {...props} program={target.kind} />;
}
