import type { SlideImage } from "@masar/domain";
import type { Locale } from "@/i18n/locales";
import type { RecommendationTarget } from "./recommendation";
import type { TopicId } from "./topics";

/** تاريخ تقويمي بصيغة ISO ‏(YYYY-MM-DD). */
export type IsoDate = string;

/** مقطع نص داخل فقرة: نص عادي أو رابط. الداخلي مسار في الموقع بلا لغة (‎/memberships‎)، والخارجي https فقط. */
export type Segment =
  | { readonly type: "text"; readonly text: string }
  | { readonly type: "link"; readonly text: string; readonly href: string };

export type Block =
  | { readonly type: "paragraph"; readonly segments: readonly Segment[] }
  | { readonly type: "list"; readonly items: readonly string[] }
  /** خطوات مرقّمة بترتيب التنفيذ */
  | { readonly type: "steps"; readonly items: readonly string[] }
  | {
      readonly type: "table";
      /** عنوان الجدول إن كان له عنوان في النص؛ وإلا تقدّمه فقرة تعرّفه */
      readonly caption?: string | undefined;
      readonly head: readonly string[];
      readonly rows: readonly (readonly string[])[];
    }
  /** تنبيه بارز، مثل «متى تراجع مختصًا» */
  | { readonly type: "note"; readonly title: string; readonly text: string }
  /** توصية حية بما يُربط به المقال: اشتراك أو برنامج أو يلا ستارت (تختفي إن لم يكن معروضًا) */
  | ({ readonly type: "recommendation" } & RecommendationTarget)
  /** اقتباس من مرجع، ومصدره اختياري (اسم المرجع كما في قائمة المراجع) */
  | { readonly type: "quote"; readonly text: string; readonly cite?: string | undefined }
  /** سؤال شائع وجوابه المباشر، ظاهران في النص (لا FAQPage: القرار 97) */
  | { readonly type: "faq"; readonly question: string; readonly answer: string }
  /** صورة من مكتبة النادي بنص بديل، وتعليق اختياري */
  | {
      readonly type: "image";
      readonly assetId: string;
      readonly alt: string;
      readonly caption?: string | undefined;
    };

export interface Section {
  /** معرّف المرساة في الرابط (‎#id‎): حروف لاتينية صغيرة وأرقام وشرطات */
  readonly id: string;
  /** العنوان سؤال، والجواب المباشر في أول فقرة بعده */
  readonly heading: string;
  readonly blocks: readonly Block[];
}

export interface Source {
  readonly title: string;
  readonly publisher: string;
  /** https فقط، وفتحه إنسان قبل النشر */
  readonly url: string;
  readonly year: number;
  /** تاريخ آخر فتح للرابط والتحقق منه */
  readonly accessed: IsoDate;
  /** لغة العنوان كما نشره صاحبه (وسم BCP 47 مثل en أو ar)، حين يختلف عن لغة الصفحة (WCAG 3.1.2) */
  readonly lang?: string | undefined;
  /** لغة اسم الناشر إن كان بلغة المرجع لا بلغة الصفحة */
  readonly publisherLang?: string | undefined;
}

/** صورة الغلاف: من المكتبة، بنص بديل بلغة الترجمة. */
export interface Cover {
  readonly assetId: string;
  readonly alt: string;
}

export interface ArticleTranslation {
  readonly title: string;
  /** عنوان البحث والمشاركة إن اختلف عن العنوان الظاهر (60 حرفًا تقريبًا) */
  readonly metaTitle?: string | undefined;
  /** وصف البحث والمشاركة: 155 حرفًا على الأكثر */
  readonly description: string;
  /** الجواب أولًا: جملتان أو ثلاث. إلزامي للنشر */
  readonly summary?: string | undefined;
  readonly keyTakeaways: readonly string[];
  readonly sections: readonly Section[];
  readonly cover?: Cover | undefined;
  readonly sources: readonly Source[];
}

export type ArticleStatus = "draft" | "published";

export interface Article {
  /** معرّف الرابط: حروف لاتينية صغيرة وأرقام بشرطات، واحد لكل اللغات */
  readonly slug: string;
  readonly topic: TopicId;
  /** «منشور» حين النسخة المعروضة هي المنشورة؛ وإلا مسودة على المعاينة بشريطها */
  readonly status: ArticleStatus;
  /** إلزامي للمنشور. المسودة بلا تاريخ نشر */
  readonly publishedAt?: IsoDate;
  readonly updatedAt: IsoDate;
  readonly reviewedAt?: IsoDate;
  /** المراجع المسمّى الذي وافق على النسخة المنشورة (نشط موافق على النشر) */
  readonly reviewer?: BlogPerson;
  /** مؤلف بشري حقيقي إن وُجد؛ وإلا فالنادي هو المؤلف */
  readonly author?: BlogPerson;
  readonly translations: Readonly<Partial<Record<Locale, ArticleTranslation>>>;
  /** صور المقال (الغلاف وكتل الصور) بمعرّفاتها */
  readonly media?: Readonly<Record<string, SlideImage>>;
}

/** شخص حقيقي ظاهر للعامة (القرار 123): مؤلف أو مراجع، بصفحته ‎/team/<slug>‎. */
export interface BlogPerson {
  readonly slug: string;
  readonly name: Readonly<Record<Locale, string>>;
  /** الصفة: «مدرب شخصي معتمد»… */
  readonly role: Readonly<Record<Locale, string>>;
  /** الشهادة أو الترخيص كما تُكتب للقارئ */
  readonly credential: Readonly<Record<Locale, string>>;
  readonly bio: Readonly<Record<Locale, string>>;
  /** لغات صفحته: الإنجليزية حين كُتب اسمه وصفته بها */
  readonly locales: readonly Locale[];
  readonly photo: SlideImage | null;
}
