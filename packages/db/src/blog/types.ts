import type { BlogStatus, BlogTopic, ReviewCheck, ReviewDecision, SlideImage } from "@masar/domain";

/**
 * سجلات المدونة كما تقرؤها الطبقات الأعلى (القرار 121). `doc` يبقى `unknown`: شكله يفرضه مخطط zod في
 * الموقع عند الكتابة والقراءة، والقاعدة لا تعرف كتله.
 */
export interface Localized {
  readonly ar: string;
  readonly en: string;
}

export interface ReferenceInput {
  readonly url: string;
  readonly title: string;
  readonly publisher: Localized;
  readonly year: number;
  readonly lang: string | null;
  /** تاريخ فتح الرابط YYYY-MM-DD */
  readonly accessedOn: string;
  readonly excerpt: string;
  /** فحص آلي من خادمنا (خط التوليد، القرار 133). لا يعدّ تحققًا بشريًا */
  readonly machineCheckedAt?: Date | null;
}

export interface ReferenceRecord extends ReferenceInput {
  readonly id: string;
  readonly position: number;
  readonly verifiedAt: Date | null;
  readonly verifiedBy: string | null;
}

export interface PersonRecord {
  readonly id: string;
  readonly slug: string;
  readonly name: Localized;
  readonly role: Localized;
  readonly credentials: Localized;
  readonly bio: Localized;
  readonly photoAssetId: string | null;
  readonly photo: SlideImage | null;
  readonly canAuthor: boolean;
  readonly canReview: boolean;
  readonly active: boolean;
  readonly consent: boolean;
  readonly consentRecordedAt: Date | null;
  readonly staffUserId: string | null;
  readonly lockToken: string;
}

export interface VersionRecord {
  readonly id: string;
  readonly seq: number;
  readonly doc: unknown;
  readonly digest: string;
  readonly coverAssetId: string | null;
  readonly locales: readonly string[];
  readonly origin: string;
  readonly createdBy: string | null;
  readonly createdAt: Date;
  /** موضوع النسخة ومؤلفها: يُراجَعان معها (القرار 127) */
  readonly topic: BlogTopic;
  readonly authorId: string | null;
  /** كُتبت بمساعدة الذكاء الاصطناعي (القرار 134): يُفصَح عنه في المقال */
  readonly aiAssisted: boolean;
  readonly author: PersonRecord | null;
  readonly references: readonly ReferenceRecord[];
  /** صور النسخة (الغلاف وكتل الصور) بنسخها */
  readonly media: readonly SlideImage[];
}

export interface ReviewRecord {
  readonly id: string;
  readonly versionId: string;
  readonly decision: ReviewDecision;
  readonly checks: readonly ReviewCheck[];
  readonly notes: string;
  readonly reviewer: PersonRecord;
  readonly staffUserId: string;
  readonly createdAt: Date;
}

/** المقال للموقع العام: النسخة المعروضة (المنشورة، أو نسخة العمل على المعاينة) ومن راجعها. */
export interface PublicArticleRecord {
  readonly id: string;
  readonly slug: string;
  readonly topic: BlogTopic;
  readonly status: BlogStatus;
  readonly firstPublishedAt: Date | null;
  /** هل المعروضة هي المنشورة؟ (لا شريط مسودة) */
  readonly showsPublished: boolean;
  readonly version: VersionRecord;
  /** موافقة المراجع على النسخة المعروضة المنشورة، أو null */
  readonly review: ReviewRecord | null;
  readonly author: PersonRecord | null;
}

/** المقال للوحة: نسخة العمل ومراجعها وآخر مراجعة ورمز القفل. */
export interface AdminArticleRecord {
  readonly id: string;
  readonly slug: string;
  readonly topic: BlogTopic;
  readonly status: BlogStatus;
  readonly origin: string;
  readonly authorId: string | null;
  readonly publishedVersionId: string | null;
  readonly firstPublishedAt: Date | null;
  readonly publishedAt: Date | null;
  readonly updatedAt: Date;
  readonly lockToken: string;
  readonly current: VersionRecord;
  readonly latestReview: ReviewRecord | null;
}
