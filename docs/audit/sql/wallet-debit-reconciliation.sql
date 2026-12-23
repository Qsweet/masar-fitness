-- =============================================================================
-- مطابقة قيود خصم المحفظة مع الطلبات  |  قراءة فقط
-- =============================================================================
-- الغرض: كشف العملاء الذين خُصم من محافظهم لطلب لم يُسدَّد بالمحفظة (الخلل EA: خصم المحفظة
--        يُعتمد رغم فشل تسوية الطلب، apps/web/src/server/wallet/actions.ts قبل الإصلاح).
-- الأمان: المعاملة READ ONLY وتنتهي بـROLLBACK. لا تكتب في أي جدول دائم ولا تقفل صفوفًا،
--         ومهلة الجملة 30 ثانية.
--         لا تعرض اسمًا ولا جوالًا: معرّف العميل ومرجع الطلب فقط.
-- التشغيل على الخادم (يشغّله المالك):
--   docker compose --project-name masar -f /opt/masar/deploy/compose.yml \
--     --env-file /opt/masar/deploy/.env exec -T db \
--     psql -U masar -d masar -v ON_ERROR_STOP=1 -f - < wallet-debit-reconciliation.sql
-- النتائج: ثلاثة جداول. الأول الحالات المتضررة، الثاني الإجمالي، الثالث سلامة الدفتر نفسه.
-- لا تصحيح هنا: التعويض قيد جديد من نوع order_refund_credit بقرار المالك، لا تعديل لقيد قائم
-- (الدفتر append-only ويمنع UPDATE وDELETE بمحفّز).
-- =============================================================================

-- REPEATABLE READ: الجداول الثلاثة تُقرأ من لقطة واحدة فلا تختلف أرقامها إن جرت عمليات أثناء التشغيل.
BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY;
SET LOCAL statement_timeout = '30s';
SET LOCAL lock_timeout = '2s';
SET LOCAL TIME ZONE 'Asia/Riyadh';

-- لا كائنات مؤقتة: PostgreSQL يمنع إنشاءها في معاملة READ ONLY، فالتعريف نفسه (CTE) يتكرر حرفيًا
-- في الجدولين 1 و2. إن عدّلت أحدهما فعدّل الآخر.

\echo
\echo '== 1) الحالات المتضررة (فارغ = لا متضررين) =='
WITH wallet_order_movements AS (
SELECT
  e.wallet_id,
  e.reference_id AS order_ref_id,
  -- الخصم مسجَّل بالسالب في العمودين: الرصيد الأساسي ورصيد المكافأة
  -SUM(e.amount_minor) FILTER (WHERE e.entry_kind = 'order_debit') AS debited_main_minor,
  -SUM(e.bonus_amount_minor) FILTER (WHERE e.entry_kind = 'order_debit') AS debited_bonus_minor,
  COALESCE(SUM(e.amount_minor) FILTER (WHERE e.entry_kind = 'order_refund_credit'), 0)
    AS refunded_main_minor,
  COALESCE(SUM(e.bonus_amount_minor) FILTER (WHERE e.entry_kind = 'order_refund_credit'), 0)
    AS refunded_bonus_minor,
  MIN(e.created_at) FILTER (WHERE e.entry_kind = 'order_debit') AS debited_at,
  COUNT(*) FILTER (WHERE e.entry_kind = 'order_debit') AS debit_entries
FROM wallet_ledger_entries e
WHERE e.reference_type = 'order'
  AND e.entry_kind IN ('order_debit', 'order_refund_credit')
GROUP BY e.wallet_id, e.reference_id
HAVING COUNT(*) FILTER (WHERE e.entry_kind = 'order_debit') > 0
),
wallet_debit_findings AS (
SELECT
  CASE
    WHEN o.id IS NULL THEN 'ORPHAN_DEBIT'                 -- خصم لطلب غير موجود
    WHEN o.customer_id <> w.customer_id THEN 'OTHER_CUSTOMER_ORDER' -- خصم لطلب عميل آخر
    WHEN o.paid_provider IS NULL THEN 'DEBIT_WITHOUT_PAYMENT'       -- خُصم والطلب لم يُدفع
    WHEN o.paid_provider <> 'masar_wallet' THEN 'PAID_BY_OTHER_PROVIDER' -- خُصم ودُفع بوسيلة أخرى
    WHEN o.paid_amount_minor <> m.debited_main_minor + m.debited_bonus_minor
      THEN 'AMOUNT_MISMATCH'                                -- المخصوم لا يساوي المسجَّل مدفوعًا
    WHEN m.debit_entries > 1 THEN 'DUPLICATE_DEBIT'         -- أكثر من خصم للطلب نفسه
  END AS finding,
  w.customer_id,
  m.wallet_id,
  o.reference AS order_reference,
  o.status::text AS order_status,
  o.paid_provider,
  o.total_minor AS order_total_minor,
  m.debited_main_minor,
  m.debited_bonus_minor,
  m.refunded_main_minor,
  m.refunded_bonus_minor,
  -- المستحق للعميل = المخصوم ناقص ما أُعيد. في الحالتين الأخيرتين يُراجَع يدويًا.
  (m.debited_main_minor - m.refunded_main_minor) AS owed_main_minor,
  (m.debited_bonus_minor - m.refunded_bonus_minor) AS owed_bonus_minor,
  m.debited_at,
  m.debit_entries
FROM wallet_order_movements m
JOIN wallet_accounts w ON w.id = m.wallet_id
-- المقارنة نصية: reference_id عمود TEXT، فلا يفشل الاستعلام على قيمة ليست UUID
LEFT JOIN orders o ON o.id::text = m.order_ref_id
)
SELECT
  finding,
  customer_id,
  wallet_id,
  order_reference,
  order_status,
  paid_provider,
  order_total_minor,
  debited_main_minor,
  debited_bonus_minor,
  owed_main_minor,
  owed_bonus_minor,
  to_char(debited_at, 'YYYY-MM-DD HH24:MI') AS debited_at_riyadh
FROM wallet_debit_findings
WHERE finding IS NOT NULL
  -- ما أُعيد كاملًا لا يُعدّ متضررًا
  AND (owed_main_minor > 0 OR owed_bonus_minor > 0)
ORDER BY debited_at;

\echo
\echo '== 2) الإجمالي حسب النوع (بالهللة وبالريال) =='
WITH wallet_order_movements AS (
SELECT
  e.wallet_id,
  e.reference_id AS order_ref_id,
  -- الخصم مسجَّل بالسالب في العمودين: الرصيد الأساسي ورصيد المكافأة
  -SUM(e.amount_minor) FILTER (WHERE e.entry_kind = 'order_debit') AS debited_main_minor,
  -SUM(e.bonus_amount_minor) FILTER (WHERE e.entry_kind = 'order_debit') AS debited_bonus_minor,
  COALESCE(SUM(e.amount_minor) FILTER (WHERE e.entry_kind = 'order_refund_credit'), 0)
    AS refunded_main_minor,
  COALESCE(SUM(e.bonus_amount_minor) FILTER (WHERE e.entry_kind = 'order_refund_credit'), 0)
    AS refunded_bonus_minor,
  MIN(e.created_at) FILTER (WHERE e.entry_kind = 'order_debit') AS debited_at,
  COUNT(*) FILTER (WHERE e.entry_kind = 'order_debit') AS debit_entries
FROM wallet_ledger_entries e
WHERE e.reference_type = 'order'
  AND e.entry_kind IN ('order_debit', 'order_refund_credit')
GROUP BY e.wallet_id, e.reference_id
HAVING COUNT(*) FILTER (WHERE e.entry_kind = 'order_debit') > 0
),
wallet_debit_findings AS (
SELECT
  CASE
    WHEN o.id IS NULL THEN 'ORPHAN_DEBIT'                 -- خصم لطلب غير موجود
    WHEN o.customer_id <> w.customer_id THEN 'OTHER_CUSTOMER_ORDER' -- خصم لطلب عميل آخر
    WHEN o.paid_provider IS NULL THEN 'DEBIT_WITHOUT_PAYMENT'       -- خُصم والطلب لم يُدفع
    WHEN o.paid_provider <> 'masar_wallet' THEN 'PAID_BY_OTHER_PROVIDER' -- خُصم ودُفع بوسيلة أخرى
    WHEN o.paid_amount_minor <> m.debited_main_minor + m.debited_bonus_minor
      THEN 'AMOUNT_MISMATCH'                                -- المخصوم لا يساوي المسجَّل مدفوعًا
    WHEN m.debit_entries > 1 THEN 'DUPLICATE_DEBIT'         -- أكثر من خصم للطلب نفسه
  END AS finding,
  w.customer_id,
  m.wallet_id,
  o.reference AS order_reference,
  o.status::text AS order_status,
  o.paid_provider,
  o.total_minor AS order_total_minor,
  m.debited_main_minor,
  m.debited_bonus_minor,
  m.refunded_main_minor,
  m.refunded_bonus_minor,
  -- المستحق للعميل = المخصوم ناقص ما أُعيد. في الحالتين الأخيرتين يُراجَع يدويًا.
  (m.debited_main_minor - m.refunded_main_minor) AS owed_main_minor,
  (m.debited_bonus_minor - m.refunded_bonus_minor) AS owed_bonus_minor,
  m.debited_at,
  m.debit_entries
FROM wallet_order_movements m
JOIN wallet_accounts w ON w.id = m.wallet_id
-- المقارنة نصية: reference_id عمود TEXT، فلا يفشل الاستعلام على قيمة ليست UUID
LEFT JOIN orders o ON o.id::text = m.order_ref_id
)
SELECT
  finding,
  COUNT(*) AS cases,
  COUNT(DISTINCT customer_id) AS customers,
  SUM(owed_main_minor) AS owed_main_minor,
  SUM(owed_bonus_minor) AS owed_bonus_minor,
  to_char((SUM(owed_main_minor) + SUM(owed_bonus_minor)) / 100.0, 'FM999G999G990D00') AS owed_sar
FROM wallet_debit_findings
WHERE finding IS NOT NULL
  AND (owed_main_minor > 0 OR owed_bonus_minor > 0)
GROUP BY finding
ORDER BY finding;

\echo
\echo '== 3) سلامة الدفتر: الرصيد يساوي مجموع القيود وآخر رصيد مسجَّل (فارغ = سليم) =='
WITH sums AS (
  SELECT
    wallet_id,
    SUM(amount_minor) AS ledger_main_minor,
    SUM(bonus_amount_minor) AS ledger_bonus_minor
  FROM wallet_ledger_entries
  GROUP BY wallet_id
),
latest AS (
  SELECT DISTINCT ON (wallet_id)
    wallet_id,
    balance_after_minor,
    bonus_balance_after_minor
  FROM wallet_ledger_entries
  ORDER BY wallet_id, created_at DESC, id DESC
)
SELECT
  w.id AS wallet_id,
  w.customer_id,
  w.balance_minor,
  COALESCE(s.ledger_main_minor, 0) AS ledger_main_minor,
  l.balance_after_minor AS last_entry_main_minor,
  w.bonus_balance_minor,
  COALESCE(s.ledger_bonus_minor, 0) AS ledger_bonus_minor,
  l.bonus_balance_after_minor AS last_entry_bonus_minor
FROM wallet_accounts w
LEFT JOIN sums s ON s.wallet_id = w.id
LEFT JOIN latest l ON l.wallet_id = w.id
WHERE w.balance_minor <> COALESCE(s.ledger_main_minor, 0)
   OR w.bonus_balance_minor <> COALESCE(s.ledger_bonus_minor, 0)
   OR w.balance_minor <> COALESCE(l.balance_after_minor, 0)
   OR w.bonus_balance_minor <> COALESCE(l.bonus_balance_after_minor, 0)
ORDER BY w.id;

ROLLBACK;
