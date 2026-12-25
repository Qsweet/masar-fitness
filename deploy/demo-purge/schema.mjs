/**
 * خطة الحذف: الجداول بترتيب المفاتيح الأجنبية، وشرط كل جدول، ومحفّز منع الحذف الذي يُعطَّل حوله داخل
 * المعاملة وحدها. `$1` في كل شرط هو حدّ الوقت (cutoff).
 *
 * لا يُمس: audit_logs (إلحاق فقط)، wallet_accounts وwallet_ledger_entries وwallet_topups (دفتر إلحاق فقط)،
 * partner_*، refunds وmanual_payments (وجود صف فيهما يرفض التنظيف)، والكتالوج والموظفون والمحتوى والإعدادات.
 * العميل الذي له محفظة أو استخدام شريك أو كود شريك يبقى كما هو.
 */
import { refuse, rows } from "./lib.mjs";

const BY_ORDER = "order_id IN (SELECT id FROM orders WHERE created_at <= $1)";

/** العميل يُحذف فقط إن لم يبقَ ما يشير إليه غير جلساته. `leads` يقرر هل طلبات التقييم تُبقيه. */
function purgedCustomers(deleteLeads) {
  const keptByLead = deleteLeads
    ? ""
    : "AND NOT EXISTS (SELECT 1 FROM assessment_requests r WHERE r.customer_id = c.id)";
  return `SELECT c.id FROM customers c WHERE c.created_at <= $1
    AND NOT EXISTS (SELECT 1 FROM wallet_accounts w WHERE w.customer_id = c.id)
    AND NOT EXISTS (SELECT 1 FROM wallet_topups t WHERE t.customer_id = c.id)
    AND NOT EXISTS (SELECT 1 FROM partner_redemptions p WHERE p.customer_id = c.id)
    AND NOT EXISTS (SELECT 1 FROM partner_code_pool k WHERE k.claimed_by_customer_id = c.id)
    ${keptByLead}`;
}

const step = (table, where, guard = null) => ({ table, where, guard });

export function deleteSteps(deleteLeads) {
  const customers = purgedCustomers(deleteLeads);
  const leads = deleteLeads
    ? [step("assessment_requests", "created_at <= $1", "assessment_requests_forbid_mutation")]
    : [];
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
    step("digital_enrollments", BY_ORDER, "digital_enrollment_integrity"),
    step("tracking_browser_purchases", BY_ORDER),
    step("tracking_outbox", BY_ORDER),
    step("order_tracking", BY_ORDER),
    step("order_receipts", BY_ORDER),
    step("payment_incidents", BY_ORDER, "payment_incidents_forbid_delete"),
    step("payment_attempts", BY_ORDER, "payment_attempts_forbid_delete"),
    step("memberships", BY_ORDER, "memberships_forbid_delete"),
    step("order_discounts", BY_ORDER, "order_discounts_forbid_mutation"),
    step("order_items", BY_ORDER, "order_items_forbid_mutation"),
    step("orders", "created_at <= $1", "orders_forbid_delete"),
    ...leads,
    step("customer_sessions", `customer_id IN (${customers})`),
    step("customer_otp_challenges", "created_at <= $1"),
    step("customers", `id IN (${customers})`, "customers_forbid_delete"),
  ];
}

/** جداول تشير إلى ما يُحذف وتبقى عمدًا: وجود صف فيها يُبقي صاحبه أو يرفض التنظيف، ولا يُحذف منها. */
const KNOWN_KEPT_REFERRERS = new Set([
  "refunds",
  "manual_payments",
  "assessment_requests",
  "wallet_accounts",
  "wallet_topups",
  "partner_redemptions",
  "partner_code_pool",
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
];

export function assertPlanSparesLedgers(steps) {
  const touched = steps.filter((entry) => NEVER_DELETED_FROM.includes(entry.table));
  if (touched.length > 0) {
    throw new Error(`the delete plan touches an append-only table: ${touched[0].table}`);
  }
}

/** كل جدول في المخطط ليس في خطة الحذف: يُتحقق بعد الحذف أن عدد صفوفه لم يتغير إطلاقًا. */
export async function keptTables(client, steps) {
  const deleted = new Set(steps.map((entry) => entry.table));
  const found = await rows(
    client,
    `SELECT tablename FROM pg_tables WHERE schemaname = current_schema()
       AND tablename <> '_prisma_migrations' ORDER BY tablename`,
  );
  return found.map((row) => row.tablename).filter((table) => !deleted.has(table));
}

/** جذور البيانات المعاملاتية: صف أحدث من الحدّ فيها يعني أن شيئًا حدث بعد الجرد. */
export const ROOT_TABLES = ["orders", "customers", "assessment_requests"];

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
}

/** حالة كل محفّزات المخطط (اسم الجدول، اسم المحفّز، مفعّل أم لا) للمقارنة قبل وبعد. */
export async function triggerStates(client) {
  const found = await rows(
    client,
    `SELECT tgrelid::regclass::text || '.' || tgname || '=' || tgenabled::text AS state
     FROM pg_trigger t JOIN pg_class c ON c.oid = t.tgrelid
     WHERE NOT tgisinternal AND c.relnamespace = current_schema()::regnamespace ORDER BY 1`,
  );
  return found.map((row) => row.state).join("\n");
}

export async function countRows(client, table, where = "TRUE", values = []) {
  const [row] = await rows(
    client,
    `SELECT count(*)::int AS n FROM ${table} WHERE ${where}`,
    values,
  );
  return row.n;
}
