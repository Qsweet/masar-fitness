import { listArticleReviews, reviewerOfStaff, type AdminArticleRecord } from "@masar/db";
import { isPublicPerson } from "@masar/domain";
import type { Metadata } from "next";
import { ArticleHeader } from "@/components/admin/blog/article-header";
import { ArticlePreview } from "@/components/admin/blog/article-preview";
import { ReviewDecisionForm } from "@/components/admin/blog/review-form";
import { ReviewHistory, ReviewReferences } from "@/components/admin/blog/review-parts";
import { Alert } from "@/components/admin/ui/kit";
import { SettingsSection, SettingsStack } from "@/components/admin/ui/section";
import { getAdminDictionary, type AdminDictionary } from "@/i18n/admin";
import { fill } from "@/i18n/fill";
import { recordReviewAction } from "@/server/admin/actions/blog-review";
import { previewArticle, requireArticle } from "@/server/admin/blog/article-view";
import { clubTimezone } from "@/server/admin/content/timezone";
import { requireStaff } from "@/server/admin/guard";
import { getDb } from "@/server/db";

/** باسم من تُسجَّل المراجعة، أو لماذا لا تُسجَّل من هذا الحساب. */
function SignerNote({ name, dictionary }: { name: string | null; dictionary: AdminDictionary }) {
  const text = dictionary.blog.review;
  return name === null ? (
    <Alert tone="warning">{text.notReviewer}</Alert>
  ) : (
    <Alert tone="info">{fill(text.signedAs, { name })}</Alert>
  );
}

/** القرار لمقال «قيد المراجعة» على نسخته الحالية؛ وإلا سطر الحالة. */
function Decision({
  record,
  dictionary,
}: {
  record: AdminArticleRecord;
  dictionary: AdminDictionary;
}) {
  return record.status === "in_review" ? (
    <ReviewDecisionForm
      action={recordReviewAction}
      articleId={record.id}
      versionId={record.current.id}
      dictionary={dictionary}
    />
  ) : (
    <Alert tone="info">{dictionary.blog.review.notInReview}</Alert>
  );
}

export function generateMetadata(): Metadata {
  return { title: getAdminDictionary().blog.nav.review };
}

/**
 * شاشة المراجعة (القرار 122): المقال كما سيظهر، وكل مرجع برابطه ومقطعه وزر التحقق، وقائمة البنود والقرار
 * والملاحظات. التوقيع للحساب المربوط بمراجع مسمّى نشط موافق، وغيره يقرأ فقط.
 */
export default async function BlogReviewPage(props: PageProps<"/admin/content/blog/[id]/review">) {
  const { staff } = await requireStaff("blog.review");
  const { id } = await props.params;
  const query = await props.searchParams;
  const article = await requireArticle(staff.clubId, id);
  const dictionary = getAdminDictionary();
  const text = dictionary.blog.review;
  const { record } = article;
  const [reviewer, reviews, preview, timezone] = await Promise.all([
    reviewerOfStaff(getDb(), staff.clubId, staff.id),
    listArticleReviews(getDb(), record.id),
    previewArticle(staff.clubId, record),
    clubTimezone(staff.clubId),
  ]);
  const signer =
    reviewer !== null && reviewer.canReview && isPublicPerson(reviewer) ? reviewer : null;
  return (
    <>
      <ArticleHeader
        record={record}
        title={article.title}
        tab="review"
        lead={text.lead}
        done={query.done}
        dictionary={dictionary}
      />
      <SignerNote name={signer?.name.ar ?? null} dictionary={dictionary} />
      <SettingsStack>
        {preview === null ? null : (
          <SettingsSection
            title={dictionary.blog.preview.title}
            description={dictionary.blog.preview.lead}
            flush
          >
            <ArticlePreview article={preview} locale="ar" admin={dictionary} />
          </SettingsSection>
        )}
        <SettingsSection
          title={text.referencesTitle}
          description={text.referencesLead}
          id="references"
        >
          <ReviewReferences
            articleId={record.id}
            references={record.current.references}
            canVerify={signer !== null}
            timezone={timezone}
            dictionary={dictionary}
          />
        </SettingsSection>
        {signer === null ? null : <Decision record={record} dictionary={dictionary} />}
        <SettingsSection title={text.historyTitle}>
          <ReviewHistory reviews={reviews} timezone={timezone} dictionary={dictionary} />
        </SettingsSection>
      </SettingsStack>
    </>
  );
}
