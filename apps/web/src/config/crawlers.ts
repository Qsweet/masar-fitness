/**
 * الزواحف المسمّاة في `robots.txt` (القرار 105، قرار المالك 2026-11-28: السماح للجميع حين يُفتح الموقع
 * للفهرسة، ومنها زواحف التدريب وفاحص إعلانات ChatGPT). `*` يسمح للجميع أصلًا؛ التسمية تجعل السياسة
 * صريحة ومُختبَرة، فحجب أي واحد لاحقًا تغيير مقصود في سطره لا أثرًا جانبيًا.
 *
 * الأسماء من وثائق أصحابها (قراءة 2026-11-28):
 * - OpenAI (platform.openai.com/docs/bots): `OAI-SearchBot` بحث ChatGPT، `GPTBot` التدريب،
 *   `ChatGPT-User` زيارة بطلب مستخدم، `OAI-AdsBot` فحص صفحات هبوط الإعلانات.
 * - Anthropic (support.claude.com/en/articles/8896518): `ClaudeBot` التدريب، `Claude-SearchBot` البحث،
 *   `Claude-User` زيارة بطلب مستخدم.
 * - Perplexity (docs.perplexity.ai/guides/bots): `PerplexityBot` البحث، `Perplexity-User` بطلب مستخدم.
 * - Google (google-common-crawlers): `Google-Extended` رمز تحكم في robots.txt لا زاحف، لتدريب Gemini
 *   وإسناده؛ لا يؤثر على البحث.
 * - Apple (support.apple.com/119829): `Applebot-Extended` رمز تحكم لتدريب نماذج Apple.
 * - `Bingbot` فهرس Bing (يغذي Copilot)، و`CCBot` زاحف Common Crawl (commoncrawl.org/ccbot).
 */
export const AI_CRAWLERS = [
  "GPTBot",
  "OAI-SearchBot",
  "ChatGPT-User",
  "OAI-AdsBot",
  "ClaudeBot",
  "Claude-SearchBot",
  "Claude-User",
  "PerplexityBot",
  "Perplexity-User",
  "Google-Extended",
  "Applebot-Extended",
  "Bingbot",
  "CCBot",
] as const;
