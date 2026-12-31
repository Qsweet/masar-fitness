/**
 * خطة الحذف: الجداول بترتيب المفاتيح الأجنبية، وشرط كل جدول، ومحفّز منع الحذف الذي يُعلَّق حوله داخل
 * المعاملة وحدها. `$1` في كل شرط هو حدّ الوقت (cutoff).
 *
 * لا يُحذف منه أبدًا: audit_logs (إلحاق فقط)، wallet_accounts وwallet_ledger_entries وwallet_topups (دفتر
 * إلحاق فقط؛ الرصيد التجريبي يُصفَّر بقيد عكسي في wallets.mjs)، partner_*، refunds وmanual_payments (وجود
 * صف فيهما يرفض التنظيف)، والكتالوج والموظفون والمحتوى والإعدادات.
 * العميل الذي له محفظة أو استخدام شريك أو كود شريك يبقى صفّه (جواله وحده) لأن ما يشير إليه لا يُحذف.
 */
import { refuse, rows, tableExists } from "./lib.mjs";

const BY_ORDER = "order_id IN (SELECT id FROM orders WHERE created_at <= $1)";
/** جدول طلبات الزوار (تجربة مجانية وتواصل) من فرع موازٍ: قد لا يكون في هذا المخطط بعد. */
export const LEAD_REQUESTS = "lead_requests";

/**
 * حقوق الخدمات (القرار 173): الأداة لا تحذف طلب خدمة ولا حجوزاته. وجود صف واحد يرفض التنظيف كله، والجدول
 * قد لا يكون في هذا المخطط بعد.
 */
const SERVICE_ENTITLEMENTS = "service_entitlements";

/** العميل يُحذف إن لم يبقَ ما يشير إليه غير ما يُحذف معه. */
export const PURGED_CUSTOMERS = `SELECT c.id FROM customers c WHERE c.created_at <= $1
    AND NOT EXISTS (SELECT 1 FROM wallet_accounts w WHERE w.customer_id = c.id)
    AND NOT EXISTS (SELECT 1 FROM wallet_topups t WHERE t.customer_id = c.id)
    AND NOT EXISTS (SELECT 1 FROM partner_redemptions p WHERE p.customer_id = c.id)
    AND NOT EXISTS (SELECT 1 FROM partner_code_pool k WHERE k.claimed_by_customer_id = c.id)`;

const step = (table, where, guard = null) => ({ table, where, guard });

/** `withLeadRequests`: هل جدول `lead_requests` موجود في هذه القاعدة. */
export function deleteSteps(withLeadRequests) {
  const visitorLeads = withLeadRequests ? [step(LEAD_REQUESTS, "created_at <= $1")] : [];
  return [
    step("digital_auth_proofs", BY_ORDER),
    step("digital_measures", BY_ORDER),
    step("digital_readiness", BY_ORDER),
    step("digital_workout_sets", BY_ORDER),
    step("digital_hydration", BY_ORDER),
    step("digital_support_cases", BY_ORDER),
    step("digital_activity", BY_ORDER),
    step("digital_delivery", BY_ORDER),
    step("digital_enrollment_freezes", BY_ORDER, "digital_enrollment_freeze_integrity"),
    step("digital_renewals", BY_ORDER, "digital_renewal_integrity"),
    step("digital_period_refunds", BY_ORDER, "digital_period_refund_integrity"),
    step("digital_enrollments", BY_ORDER, "digital_enrollment_integrity"),
    step("tracking_browser_purchases", BY_ORDER),
    step("tracking_outbox", BY_ORDER),
    step("order_tracking", BY_ORDER),
    step("order_receipts", BY_ORDER),
    step("installment_messages", BY_ORDER),
    step("order_contracts", BY_ORDER, "order_contracts_forbid_mutation"),
    step("payment_incidents", BY_ORDER, "payment_incidents_forbid_delete"),
    step("payment_attempts", BY_ORDER, "payment_attempts_forbid_delete"),
    step("installments", BY_ORDER, "installments_forbid_delete"),
    step("installment_plans", BY_ORDER, "installment_plans_forbid_delete"),
    step("memberships", BY_ORDER, "memberships_forbid_delete"),
    step("order_discounts", BY_ORDER, "order_discounts_forbid_mutation"),
    step("order_items", BY_ORDER, "order_items_forbid_mutation"),
    step("orders", "created_at <= $1", "orders_forbid_delete"),
    step("assessment_requests", "created_at <= $1", "assessment_requests_forbid_mutation"),
    ...visitorLeads,
    // كل الجلسات حتى الحدّ، ومنها جلسات من يبقى صفّه: دخول تجريبي لا يبقى صالحًا بعد الافتتاح
    step("customer_sessions", "created_at <= $1"),
    step("customer_otp_challenges", "created_at <= $1"),
    step("customers", `id IN (${PURGED_CUSTOMERS})`, "customers_forbid_delete"),
  ];
}

export async function presentSteps(client) {
  return deleteSteps(await tableExists(client, LEAD_REQUESTS));
}

/** جداول تشير إلى ما يُحذف وتبقى عمدًا: وجود صف فيها يُبقي صاحبه أو يرفض التنظيف، ولا يُحذف منها. */
const KNOWN_KEPT_REFERRERS = new Set([
  "refunds",
  "manual_payments",
  "installment_manual_payments",
  "assessment_requests",
  "wallet_accounts",
  "wallet_topups",
  "partner_redemptions",
  "partner_code_pool",
  SERVICE_ENTITLEMENTS,
]);

/**
 * جداول الإلحاق فقط التي لا يُعلَّق حارسها ولا يُحذف منها أبدًا، مهما تغيّرت الخطة أعلاه: التدقيق، دفتر
 * المحفظة، الاستردادات، والتسويات اليدوية. فحص ثابت عند كل تشغيل، لا تعليق في وثيقة.
 */
const NEVER_DELETED_FROM = [
  "audit_logs",
  "wallet_accounts",
  "wallet_ledger_entries",
  "wallet_topups",
  "refunds",
  "manual_payments",
  "installment_manual_payments",
];

export function assertPlanSparesLedgers(steps) {
  const touched = steps.filter((entry) => NEVER_DELETED_FROM.includes(entry.table));
  if (touched.length > 0) {
    throw new Error(`the delete plan touches an append-only table: ${touched[0].table}`);
  }
}

/** جداول الدفتر: مقفلة أثناء التنظيف، فعددها بعده معروف بالضبط (الدفتر يزيد بقيود التصفير وحدها). */
export const LEDGER_TABLES = ["wallet_accounts", "wallet_ledger_entries", "wallet_topups"];
/**
 * جداول ينقص عددها بعمل الموقع العادي (تنظيف ما انتهى، أو تعديل موظف يستبدل الصفوف): لا تُفحص، لأن
 * الموقع يعمل أثناء التنظيف والأداة لا تقفلها ولا تكتب فيها.
 */
const SHRINKS_BY_ITSELF = new Set([
  "rate_limit_counters",
  "partner_sessions",
  "digital_trial_links",
  "digital_trial_sessions",
  "digital_trial_activity",
  "digital_trial_sets",
  "staff_recovery_codes",
  "product_benefits",
  "product_addons",
  "promotion_products",
  "content_draft_entries",
  "content_slides",
]);

/**
 * كل جدول في المخطط ليس في خطة الحذف. القاعدة بعد الحذف: لا ينقص عدد أي منها (الزيادة من عمل الموقع
 * مقبولة: جلسة موظف، سطر تدقيق، عدّاد)، إلا ما في `SHRINKS_BY_ITSELF` فلا يُفحص.
 */
export async function keptTables(client, steps) {
  const deleted = new Set(steps.map((entry) => entry.table));
  const found = await rows(
    client,
    `SELECT tablename FROM pg_tables WHERE schemaname = current_schema()
       AND tablename <> '_prisma_migrations' ORDER BY tablename`,
  );
  return found
    .map((row) => row.tablename)
    .filter((table) => !deleted.has(table) && !SHRINKS_BY_ITSELF.has(table));
}

/** جداول فيها `created_at` وتمثّل نشاط زائر أو مال: صف أحدث من الحدّ فيها يعني أن شيئًا حدث بعد الجرد. */
const ROOT_TABLES = [
  "orders",
  "customers",
  "customer_sessions",
  "assessment_requests",
  "wallet_accounts",
  "wallet_topups",
  "wallet_ledger_entries",
];

export function rootTables(steps) {
  const leads = steps.some((entry) => entry.table === LEAD_REQUESTS) ? [LEAD_REQUESTS] : [];
  return [...ROOT_TABLES, ...leads];
}

/**
 * ترتيب القفل: الطلبات ثم العملاء أولًا، ثم الباقي بترتيب ثابت. الموقع يقفل صف الطلب أو صف العميل ثم
 * يكتب في البقية، فمن سبق إلى أحدهما ينتظره الآخر عند أول جدول ولا يتشابكان.
 */
export function lockOrder(steps) {
  const first = ["orders", "customers"];
  const rest = [...new Set([...steps.map((entry) => entry.table), ...LEDGER_TABLES])]
    .filter((table) => !first.includes(table))
    .sort();
  return [...first, ...rest, "refunds", "manual_payments", "installment_manual_payments"];
}

const REFERRERS = `
  SELECT DISTINCT conrelid::regclass::text AS child, confrelid::regclass::text AS parent
  FROM pg_constraint WHERE contype = 'f' AND connamespace = current_schema()::regnamespace`;

/**
 * انحراف المخطط: جدول جديد يشير إلى جدول يُحذف منه ولا تعرفه هذه الأداة. الحذف كان سيفشل بمفتاح أجنبي
 * أو يترك صفوفًا يتيمة لو كان المفتاح CASCADE، فيُرفض قبل أي شيء.
 */
export async function assertKnownSchema(client) {
  const deleted = new Set(deleteSteps(true).map((entry) => entry.table));
  const unknown = (await rows(client, REFERRERS))
    .filter((fk) => deleted.has(fk.parent))
    .filter((fk) => !deleted.has(fk.child) && !KNOWN_KEPT_REFERRERS.has(fk.child))
    .map((fk) => `${fk.child} -> ${fk.parent}`);
  if (unknown.length > 0) {
    refuse(`the schema is newer than this tool; unknown referencing tables: ${unknown.join(", ")}`);
  }
  const hasServices = await tableExists(client, SERVICE_ENTITLEMENTS);
  if (hasServices && (await countRows(client, SERVICE_ENTITLEMENTS)) > 0) {
    refuse("service entitlements exist; this tool does not delete service orders");
  }
}

/** حالة كل محفّزات المخطط (اسم الجدول، اسم المحفّز، مفعّل أم لا) للمقارنة قبل وبعد. */
export async function triggerStates(client) {
  return (await triggerRows(client)).join("\n");
}

/** محفّزات ليست في حالتها العادية (`O`): معطّلة أو مقصورة على النسخ. لا يجوز أن يوجد منها شيء. */
export async function abnormalTriggers(client) {
  return (await triggerRows(client)).filter((state) => !state.endsWith("=O"));
}

async function triggerRows(client) {
  const found = await rows(
    client,
    `SELECT tgrelid::regclass::text || '.' || tgname || '=' || tgenabled::text AS state
     FROM pg_trigger t JOIN pg_class c ON c.oid = t.tgrelid
     WHERE NOT tgisinternal AND c.relnamespace = current_schema()::regnamespace ORDER BY 1`,
  );
  return found.map((row) => row.state);
}

export async function countRows(client, table, where = "TRUE", values = []) {
  const [row] = await rows(
    client,
    `SELECT count(*)::int AS n FROM ${table} WHERE ${where}`,
    values,
  );
  return row.n;
}
