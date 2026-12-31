/**
 * حزمة مقالات الإطلاق (القرار 150): مسودات تُستورد مع القديمة، ملف لكل مقال في `launch/`. الترتيب هنا هو
 * ترتيب النشر المقترح: كل مقال لا يربط إلا بما قبله، فلا ينتظر منشورٌ مقالًا لم يُنشر (اختبار الموقع).
 */
import { readFileSync } from "node:fs";
import { articlePayload, isRecord, type ImportArticle } from "./article-payload";

export const LAUNCH_SLUGS = [
  "best-mens-gym-buraidah-checklist",
  "first-day-at-the-gym-beginners",
  "beginner-weight-training-plan-3-days",
  "mens-indoor-pool-buraidah-guide",
  "daily-protein-needs-muscle",
  "how-to-choose-online-personal-trainer",
  "sauna-steam-jacuzzi-difference",
  "ramadan-diet-plan-for-gym",
  "calories-needed-to-lose-weight",
  "learn-to-swim-for-adults",
  "home-workout-no-equipment-beginners",
  "muscle-soreness-after-workout",
  "belly-fat-exercises-truth",
  "personal-trainer-buraidah",
  "how-many-steps-a-day-to-lose-weight",
  "hot-cold-jacuzzi-after-workout",
  "eat-before-or-after-workout",
  "cardio-before-or-after-weights",
  "womens-home-workout-plan",
  "swimming-benefits-weight-loss",
  "creatine-benefits-dose-safety",
  "hyrox-beginner-guide-saudi",
  "weight-loss-plateau-reasons",
  "return-to-gym-after-injury",
  // دفعة بريدة (2026-12-26): النوادي والمسابح والإصابات
  "walking-track-or-gym-buraidah",
  "buraidah-pools-hourly-rental-or-club",
  "physiotherapy-or-sports-rehab-buraidah",
  // دفعة بريدة الثانية (2026-12-28)
  "sukkari-dates-before-workout",
  "saudi-food-calories",
  "weight-gain-for-skinny-men",
  "workout-after-work-or-late-night",
  "gym-after-40-men",
  "first-swimming-lesson-adults",
  "summer-training-buraidah-heat",
  // العودة ورمضان (2026-12-31)
  "return-to-gym-after-long-break",
  "ramadan-gym-schedule-buraidah",
] as const;

export function launchArticles(): readonly ImportArticle[] {
  return LAUNCH_SLUGS.map((slug) => {
    const file = `launch/${slug}.json`;
    const payload: unknown = JSON.parse(
      readFileSync(new URL(`./${file}`, import.meta.url), "utf8"),
    );
    if (!isRecord(payload) || payload.v !== 1) {
      throw new Error(`${file}: إصدار الحمولة غير معروف`);
    }
    const article = articlePayload(file, payload.article);
    if (article.slug !== slug) {
      throw new Error(`${file}: المعرّف داخل الملف لا يطابق اسمه`);
    }
    return article;
  });
}
