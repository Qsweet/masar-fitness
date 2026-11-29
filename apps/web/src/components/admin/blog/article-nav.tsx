import {
  blogArticlePath,
  blogPreviewPath,
  blogReferencesPath,
  blogReviewPath,
  blogStatusPath,
} from "@/config/admin-blog";
import type { AdminDictionary } from "@/i18n/admin";
import { Tabs } from "../ui/kit";
import styles from "./blog.module.css";

export type ArticleTab = "editor" | "references" | "preview" | "review" | "status";

/** صفحات المقال الخمس بروابط حقيقية: المحرر، والمراجع، والمعاينة، والمراجعة، والحالة والنشر. */
export function ArticleNav({
  id,
  current,
  dictionary,
}: {
  readonly id: string;
  readonly current: ArticleTab;
  readonly dictionary: AdminDictionary;
}) {
  const text = dictionary.blog.nav;
  const tabs = [
    { id: "editor", label: text.editor, href: blogArticlePath(id) },
    { id: "references", label: text.references, href: blogReferencesPath(id) },
    { id: "preview", label: text.preview, href: blogPreviewPath(id) },
    { id: "review", label: text.review, href: blogReviewPath(id) },
    { id: "status", label: text.status, href: blogStatusPath(id) },
  ];
  return (
    <div className={styles.subnav}>
      <Tabs label={dictionary.blog.title} current={current} tabs={tabs} />
    </div>
  );
}
