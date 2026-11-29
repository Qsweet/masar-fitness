import "server-only";
import { blogImageKind, findAssetByHash, isShowcaseImage, type BlogImageKind } from "@masar/db";
import { hasPermission, liveSlides, type SliderState } from "@masar/domain";
import { MEDIA_FILE_SHAPE, MEDIA_HASH_SHAPE, type MediaFormat } from "@/config/media-library";
import { getDb } from "../db";
import { getEnv } from "../env";
import { blogScope } from "../blog";
import { isAdminEnabled } from "../admin/flag";
import { currentStaffSession } from "../admin/session";
import { publishedSlider } from "../content/site-content";
import { readVariant } from "./store";

/**
 * خدمة نسخ الصور (docs/ADMIN_A3_SLIDER.md §6.2، القرار 77): للعامة صور الشرائح السارية الآن في الإصدار
 * المنشور (من ذاكرة قارئ المحتوى) وصور عروض الواجهة الظاهرة في نافذتها (القرار 117)، بتخزين سنة ثابت
 * (الملف لا يتغير تحت بصمته)، وصور المقالات الظاهرة وصور الأشخاص الظاهرين (القرار 123)؛ وللموظف بجلسة كاملة و`content.read` أو `promotions.read` صور ناديه كلها
 * بلا تخزين (المكتبة والمعاينة). غير ذلك 404، وصورة لم تُنشر لا تُرى من خارج اللوحة.
 */
const PUBLIC_CACHE = "public, max-age=31536000, immutable";
const PRIVATE_CACHE = "private, no-store";
/** صورة شخص: موافقته قد تُسحب فتختفي صورته، فلا تخزين سنة ثابتًا بل خمس دقائق (القرار 129). */
const PERSON_CACHE = "public, max-age=300";

/** سياسة تخزين صورة المدونة بنوعها: صورة المقال لا تتغير تحت بصمتها، وصورة الشخص قصيرة. */
export function blogImageCache(kind: BlogImageKind): string {
  return kind === "person" ? PERSON_CACHE : PUBLIC_CACHE;
}
const NOT_FOUND = 404;
const TYPES: Readonly<Record<MediaFormat, string>> = { avif: "image/avif", webp: "image/webp" };

export interface MediaRequest {
  readonly hash: string;
  readonly width: number;
  readonly format: MediaFormat;
}

/** المعاملان بشكلهما الحرفي، أو null: لا مقطع `..` ولا امتداد آخر يصل إلى القرص. */
export function parseMediaRequest(hash: string, file: string): MediaRequest | null {
  const match = MEDIA_FILE_SHAPE.exec(file);
  if (!MEDIA_HASH_SHAPE.test(hash) || match === null) {
    return null;
  }
  const format = match[2] === "avif" ? "avif" : "webp";
  return { hash, width: Number(match[1]), format };
}

/**
 * صور الشرائح السارية الآن في الإصدار المنشور: وحدها تُخدَّم للعامة. صورة شريحة مخفية أو مجدولة أو
 * منتهية لا تُرى من خارج اللوحة (والمجدولة تظهر في وقتها بلا نشر).
 */
export function liveImageHashes(slider: SliderState, now: Date): ReadonlySet<string> {
  return new Set(
    liveSlides(slider.slides, now).flatMap((slide) =>
      slide.mobile === null ? [slide.desktop.hash] : [slide.desktop.hash, slide.mobile.hash],
    ),
  );
}

/** من يرى مكتبة ناديه في اللوحة: محرر المحتوى، ومن يدير العروض (معاينة عرض الواجهة بصورته). */
function seesLibrary(role: Parameters<typeof hasPermission>[0]): boolean {
  return (
    hasPermission(role, "content.read") ||
    hasPermission(role, "promotions.read") ||
    hasPermission(role, "blog.read")
  );
}

/** صورة من مكتبة نادي الموظف لمن يرى المكتبة؛ بلا كوكي جلسة لا قراءة للقاعدة. */
async function staffAccess(hash: string): Promise<{ clubId: string; cache: string } | null> {
  const current = isAdminEnabled() ? await currentStaffSession() : null;
  if (current?.stage !== "full" || !seesLibrary(current.staff.role)) {
    return null;
  }
  const own = await findAssetByHash(getDb(), current.staff.clubId, hash);
  return own === null ? null : { clubId: current.staff.clubId, cache: PRIVATE_CACHE };
}

/**
 * نادي الصورة وسياسة تخزينها لمن طلبها، أو null. الشرائح أولًا من الذاكرة، ثم الموظف (مصغّرات المكتبة لا
 * تدفع استعلام العروض)، ثم صورة عرض واجهة ظاهر في نافذته باستعلام صغير واحد (القرار 119).
 */
async function access(hash: string, now: Date): Promise<{ clubId: string; cache: string } | null> {
  // استعلام صغير واحد (آخر إصدار)، واللقطة المحلَّلة من ذاكرة القارئ بمعرّف الإصدار
  const site = await publishedSlider();
  if (site.clubId !== null && liveImageHashes(site.slider, now).has(hash)) {
    return { clubId: site.clubId, cache: PUBLIC_CACHE };
  }
  const staff = await staffAccess(hash);
  if (staff !== null) {
    return staff;
  }
  if (site.clubId !== null && (await isShowcaseImage(getDb(), site.clubId, hash, now))) {
    return { clubId: site.clubId, cache: PUBLIC_CACHE };
  }
  const blog =
    site.clubId === null ? null : await blogImageKind(getDb(), site.clubId, hash, blogScope());
  return site.clubId === null || blog === null
    ? null
    : { clubId: site.clubId, cache: blogImageCache(blog) };
}

function notFoundResponse(): Response {
  return new Response(null, {
    status: NOT_FOUND,
    headers: { "Cache-Control": PRIVATE_CACHE, "X-Content-Type-Options": "nosniff" },
  });
}

export async function serveMedia(hash: string, file: string): Promise<Response> {
  const request = parseMediaRequest(hash, file);
  const root = getEnv().MEDIA_DIR;
  if (request === null || root === null) {
    return notFoundResponse();
  }
  const allowed = await access(request.hash, new Date());
  const data =
    allowed === null
      ? null
      : await readVariant(root, allowed.clubId, request.hash, request.width, request.format);
  if (allowed === null || data === null) {
    return notFoundResponse();
  }
  return new Response(new Uint8Array(data), {
    headers: {
      "Content-Type": TYPES[request.format],
      "Content-Length": String(data.byteLength),
      "Cache-Control": allowed.cache,
      "Content-Disposition": "inline",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
