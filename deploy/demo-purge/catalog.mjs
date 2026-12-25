/**
 * صفوف الكتالوج التي أنشأتها البذرة التجريبية (packages/db/prisma/seed-demo.ts)، والاسم القديم للمنتج الرقمي.
 * لا حذف هنا ولا تغيير سعر: الإضافة والكوبونان التجريبيان يُؤرشفان بدلالات اللوحة نفسها (`product_archived`
 * و`promotion_ended` في التدقيق)، والاسم يُحدَّث في عمودي الاسم وحدهما.
 */
import { rows } from "./lib.mjs";

/** علامات البذرة بالحرف: الرابط والاسم معًا، فلا يُؤرشف منتج حقيقي أخذ الرابط نفسه. */
const DEMO_ADDON = { slug: "demo-addon", nameEn: "Demo add-on" };
const DEMO_COUPONS = [
  { code: "DEMO10", nameEn: "Demo coupon" },
  { code: "DEMOONCE", nameEn: "Demo single-use" },
];
/** باقات البذرة بأسعار النادي المؤقتة: تبقى، وتُعرض للمالك ليؤكد أسعارها. */
const SEED_PLAN_SLUGS = ["three-months", "six-months", "one-year", "one-month"];
/** منتج معاينة يلا ستارت (apps/web/scripts/seed-online-preview.ts): مخفي خارج وضع المعاينة. */
const PREVIEW_PROGRAM_SLUG = "be-strong-preview";

/** كلمة «عزم» أينما وردت، كما تقنّعها الواجهة (`sanitizeProgramName`): للبحث والعرض في الجرد وحده. */
export const OLD_NAME_AR = "عَ?زْ?م";
/**
 * هدف إعادة التسمية: الاسم كله «عزم» (بتشكيل أو بلا تشكيل، وبمسافات حوله)، أو الاسم الإنجليزي كله AZM.
 * مطابقة كاملة لا جزئية: منتج اسمه «برنامج العزم للمبتدئين» لا يُمس.
 */
const OLD_WHOLE_NAME_AR = "^\\s*عَ?زْ?م\\s*$";
const OLD_NAME_EN = "^\\s*azm\\s*$";
/** `onlineBrand.name` و`onlineBrand.latinName` (apps/web/src/i18n/dictionaries/online-brand-ar.ts). */
export const NEW_NAME = { ar: "يلا ستارت", en: "Yalla Start" };

const SOURCE = "deploy/demo-purge";

function seedMarker(product) {
  if (product.slug === DEMO_ADDON.slug) return "DEMO (seed-demo.ts)";
  if (product.slug === PREVIEW_PROGRAM_SLUG) return "PREVIEW (seed-online-preview.ts)";
  return SEED_PLAN_SLUGS.includes(product.slug) ? "seed-origin plan: owner confirms price" : "";
}

export async function readProducts(client) {
  const found = await rows(
    client,
    `SELECT p.slug, p.kind::text AS kind, p.status::text AS status, p.name_ar, p.name_en,
       (SELECT v.price_minor FROM product_versions v WHERE v.product_id = p.id
          AND v.valid_from <= now() AND (v.valid_until IS NULL OR v.valid_until > now())
          ORDER BY v.valid_from DESC LIMIT 1) AS price_minor
     FROM products p ORDER BY p.kind, p.sort_order, p.slug`,
  );
  return found.map((product) => ({ ...product, marker: seedMarker(product) }));
}

export async function readPromotions(client) {
  const found = await rows(
    client,
    "SELECT code, status::text AS status, name_en FROM promotions ORDER BY created_at, code",
  );
  const demo = (row) => DEMO_COUPONS.some((c) => c.code === row.code && c.nameEn === row.name_en);
  return found.map((row) => ({ ...row, marker: demo(row) ? "DEMO (seed-demo.ts)" : "" }));
}

const DEMO_ADDON_ROWS = `kind = 'addon' AND slug = $1 AND name_en = $2 AND status <> 'archived'`;
const DEMO_COUPON_ROWS = `status <> 'archived' AND (code, name_en) IN (($1, $2), ($3, $4))`;
const addonValues = [DEMO_ADDON.slug, DEMO_ADDON.nameEn];
const couponValues = DEMO_COUPONS.flatMap((coupon) => [coupon.code, coupon.nameEn]);

export async function countSeedCatalog(client) {
  const [row] = await rows(
    client,
    `SELECT (SELECT count(*)::int FROM products WHERE ${DEMO_ADDON_ROWS}) AS products,
       (SELECT count(*)::int FROM promotions
          WHERE status <> 'archived' AND (code, name_en) IN (($3, $4), ($5, $6))) AS promotions`,
    [...addonValues, ...couponValues],
  );
  return row;
}

const AUDIT = `INSERT INTO audit_logs
  (id, club_id, entity_type, entity_id, action, from_state, to_state, actor, data, created_at)`;

/** الأرشفة كما تفعلها اللوحة: الحالة، وطابع التعديل، وسطر تدقيق بالحالتين. الفاعل `system`. */
export async function archiveSeedCatalog(client) {
  const products = await client.query(
    `WITH changed AS (
       UPDATE products p SET status = 'archived', updated_at = greatest(now(), p.updated_at + interval '1 millisecond')
       FROM (SELECT id, status FROM products WHERE ${DEMO_ADDON_ROWS} FOR UPDATE) before
       WHERE p.id = before.id RETURNING p.id, p.club_id, p.slug, before.status AS was)
     ${AUDIT} SELECT gen_random_uuid(), club_id, 'product', id, 'product_archived', was::text,
       'archived', 'system', jsonb_build_object('slug', slug, 'source', '${SOURCE}'), now() FROM changed`,
    addonValues,
  );
  const promotions = await client.query(
    `WITH changed AS (
       UPDATE promotions p SET status = 'archived', updated_at = greatest(now(), p.updated_at + interval '1 millisecond')
       FROM (SELECT id, status FROM promotions WHERE ${DEMO_COUPON_ROWS} FOR UPDATE) before
       WHERE p.id = before.id RETURNING p.id, p.club_id, p.code, before.status AS was)
     ${AUDIT} SELECT gen_random_uuid(), club_id, 'promotion', id, 'promotion_ended', was::text,
       'archived', 'system', jsonb_build_object('code', code, 'source', '${SOURCE}'), now() FROM changed`,
    couponValues,
  );
  return { products: products.rowCount, promotions: promotions.rowCount };
}

const RENAME_TARGETS = `kind = 'digital_program' AND (name_ar ~ $1 OR name_en ~* $2)`;
const renameValues = [OLD_WHOLE_NAME_AR, OLD_NAME_EN];

export function readRenameTargets(client) {
  return rows(
    client,
    `SELECT slug, status::text AS status, name_ar, name_en FROM products
     WHERE ${RENAME_TARGETS} ORDER BY slug`,
    renameValues,
  );
}

/** عمودا الاسم وحدهما (محفّز products_guard يثبّت الهوية والرابط). سطر تدقيق `product_updated` لكل منتج. */
export async function renamePrograms(client) {
  const result = await client.query(
    `WITH changed AS (
       UPDATE products SET name_ar = $3, name_en = $4,
         updated_at = greatest(now(), updated_at + interval '1 millisecond')
       WHERE ${RENAME_TARGETS} RETURNING id, club_id, slug)
     ${AUDIT} SELECT gen_random_uuid(), club_id, 'product', id, 'product_updated', NULL, NULL,
       'system', jsonb_build_object('slug', slug, 'title_ar', $3::text, 'title_en', $4::text,
         'source', '${SOURCE}'), now() FROM changed`,
    [...renameValues, NEW_NAME.ar, NEW_NAME.en],
  );
  return result.rowCount;
}

const TEXT_COLUMNS = `
  SELECT table_name, column_name FROM information_schema.columns
  WHERE table_schema = current_schema() AND table_name <> '_prisma_migrations'
    AND data_type IN ('text', 'character varying', 'character', 'json', 'jsonb')
  ORDER BY table_name, ordinal_position`;

/**
 * كل عمود نصي أو JSON فيه الاسم القديم، بالعدد فقط. «عزم» كلمة عربية عادية أيضًا، فالمطابقة في المقالات
 * والمحتوى لا تعني اسم المنتج: تُعرض ليراجعها المالك ولا يُعدَّل منها شيء.
 */
export async function scanOldName(client) {
  const hits = [];
  for (const { table_name: table, column_name: column } of await rows(client, TEXT_COLUMNS)) {
    const [row] = await rows(
      client,
      `SELECT count(*)::int AS n FROM "${table}" WHERE "${column}"::text ~ $1`,
      [OLD_NAME_AR],
    );
    if (row.n > 0) hits.push({ place: `${table}.${column}`, rows: row.n });
  }
  return hits;
}
