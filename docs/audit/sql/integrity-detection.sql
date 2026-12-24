-- =============================================================================
-- كشف صفوف تخالف قواعد السلامة قبل تثبيت أي قيد  |  قراءة فقط
-- =============================================================================
-- الغرض: عدّ الصفوف القائمة التي تخالف قواعد لا يفرضها PostgreSQL على القديم. الجدول والتفسير في
--        docs/engineering/DATABASE_REVIEW_2026-12.md.
-- الأمان: معاملة READ ONLY تنتهي بـROLLBACK، بلا قفل صفوف، ومهلة الجملة 30 ثانية.
--         لا يعرض اسمًا ولا جوالًا ولا بريدًا ولا كودًا: معرّفات صفوف فقط (خمسة لكل فحص).
-- يعمل قبل ترحيل 20261226130000 وبعده: لا يذكر كائنًا أنشأه ذلك الترحيل.
-- التشغيل على الخادم (يشغّله المالك):
--   docker compose --project-name masar -f /opt/masar/deploy/compose.yml \
--     --env-file /opt/masar/deploy/.env exec -T db \
--     psql -U masar -d masar -v ON_ERROR_STOP=1 -f - < integrity-detection.sql
-- النتيجة: سطر لكل فحص. violations = 0 يعني أن القيد المقابل آمن للتثبيت.
-- لا تصحيح هنا: كل صف مخالف يُراجَع بقرار المالك. النتائج لا تُنسخ إلى أي وثيقة في git.
-- =============================================================================

BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY;
SET LOCAL statement_timeout = '30s';
SET LOCAL lock_timeout = '2s';
SET LOCAL TIME ZONE 'Asia/Riyadh';

\echo
\echo '== أ) شرط VALIDATE للقيود المضافة NOT VALID في 20261226130000 =='
WITH findings AS (
  SELECT 'A1 wallet_ledger_entry_sign' AS check_name, e.id
  FROM wallet_ledger_entries e
  WHERE NOT CASE e.entry_kind
    WHEN 'order_debit' THEN e.amount_minor <= 0 AND e.bonus_amount_minor <= 0
    WHEN 'admin_adjustment' THEN TRUE
    ELSE e.amount_minor >= 0 AND e.bonus_amount_minor >= 0 END
  UNION ALL
  SELECT 'A2 wallet_topups_settled_state', t.id
  FROM wallet_topups t WHERE (t.status = 'settled') <> (t.settled_at IS NOT NULL)
  UNION ALL
  SELECT 'A3 partner_redemptions_redeemed_state', r.id
  FROM partner_redemptions r WHERE (r.status = 'redeemed') <> (r.redeemed_at IS NOT NULL)
  UNION ALL
  SELECT 'A4 partner_code_pool_claim_complete', c.id
  FROM partner_code_pool c WHERE (c.claimed_at IS NULL) <> (c.claimed_by_customer_id IS NULL)
  UNION ALL
  SELECT 'A5 partner_code_pool_claimed_by_fkey', c.id
  FROM partner_code_pool c
  WHERE c.claimed_by_customer_id IS NOT NULL
    AND NOT EXISTS (SELECT 1 FROM customers u WHERE u.id = c.claimed_by_customer_id)
), checks (check_name) AS (
  VALUES ('A1 wallet_ledger_entry_sign'), ('A2 wallet_topups_settled_state'),
    ('A3 partner_redemptions_redeemed_state'), ('A4 partner_code_pool_claim_complete'),
    ('A5 partner_code_pool_claimed_by_fkey')
)
SELECT c.check_name, COUNT(f.id) AS violations,
  (array_agg(f.id ORDER BY f.id) FILTER (WHERE f.id IS NOT NULL))[1:5] AS sample_ids
FROM checks c LEFT JOIN findings f USING (check_name)
GROUP BY c.check_name ORDER BY c.check_name;

\echo
\echo '== ب) قواعد بلا قيد في القاعدة: هل في البيانات ما يخالفها؟ =='
WITH findings AS (
  -- استفادات فوق سقف العرض (EA-048). المعرّف: العرض
  SELECT 'B01 partner offer over its cap' AS check_name, o.id
  FROM partner_offers o
  WHERE o.max_redemptions IS NOT NULL
    AND (SELECT COUNT(*) FROM partner_redemptions r WHERE r.offer_id = o.id) > o.max_redemptions
  UNION ALL
  SELECT 'B02 partner offer window reversed', o.id
  FROM partner_offers o WHERE o.ends_at <= o.starts_at
  UNION ALL
  SELECT 'B03 shared-code offer without a code', o.id
  FROM partner_offers o
  WHERE o.redemption_mode = 'shared_code' AND COALESCE(btrim(o.shared_code), '') = ''
  UNION ALL
  SELECT 'B04 redemption by a customer of another club', r.id
  FROM partner_redemptions r
  JOIN partner_offers o ON o.id = r.offer_id
  JOIN partners p ON p.id = o.partner_id
  JOIN customers c ON c.id = r.customer_id
  WHERE c.club_id <> p.club_id
  UNION ALL
  SELECT 'B05 order customer in another club', o.id
  FROM orders o JOIN customers c ON c.id = o.customer_id WHERE c.club_id <> o.club_id
  UNION ALL
  SELECT 'B06 wallet customer in another club', w.id
  FROM wallet_accounts w JOIN customers c ON c.id = w.customer_id WHERE c.club_id <> w.club_id
  UNION ALL
  SELECT 'B07 top-up customer or club differs from its wallet', t.id
  FROM wallet_topups t JOIN wallet_accounts w ON w.id = t.wallet_id
  WHERE (t.customer_id, t.club_id) IS DISTINCT FROM (w.customer_id, w.club_id)
  UNION ALL
  -- أكثر من محاولة سدّدت الطلب نفسه. شرط الفهرس الفريد الجزئي على settlement_result = 'paid'
  SELECT 'B08 order settled by more than one attempt', a.order_id
  FROM payment_attempts a WHERE a.settlement_result = 'paid'
  GROUP BY a.order_id HAVING COUNT(*) > 1
  UNION ALL
  -- طلب رقمي مدفوع بلا وصول ممنوح
  SELECT 'B09 paid digital order without a granted enrollment', o.id
  FROM orders o
  WHERE o.status IN ('paid', 'fulfilled')
    AND EXISTS (SELECT 1 FROM order_items i WHERE i.order_id = o.id AND i.kind = 'digital_program')
    AND NOT EXISTS (SELECT 1 FROM digital_enrollments e
      WHERE e.order_id = o.id AND e.granted_at IS NOT NULL)
  UNION ALL
  -- وصول ممنوح لطلب لم يُدفع قط
  SELECT 'B10 granted enrollment on an order never paid', e.order_id
  FROM digital_enrollments e JOIN orders o ON o.id = e.order_id
  WHERE e.granted_at IS NOT NULL AND o.paid_at IS NULL
  UNION ALL
  -- عضويتان نافذتان لعميل واحد تتقاطع مدتاهما (القرار 35). المعرّف: العضوية الأحدث
  SELECT DISTINCT 'B11 overlapping memberships of one customer', later.id
  FROM memberships later
  JOIN memberships earlier ON earlier.customer_id = later.customer_id
    AND (earlier.starts_on, earlier.id) < (later.starts_on, later.id)
    AND later.starts_on < earlier.ends_on
  WHERE later.status IN ('scheduled', 'active', 'frozen')
    AND earlier.status IN ('scheduled', 'active', 'frozen')
), checks (check_name) AS (
  VALUES ('B01 partner offer over its cap'), ('B02 partner offer window reversed'),
    ('B03 shared-code offer without a code'), ('B04 redemption by a customer of another club'),
    ('B05 order customer in another club'),
    ('B06 wallet customer in another club'),
    ('B07 top-up customer or club differs from its wallet'),
    ('B08 order settled by more than one attempt'),
    ('B09 paid digital order without a granted enrollment'),
    ('B10 granted enrollment on an order never paid'),
    ('B11 overlapping memberships of one customer')
)
SELECT c.check_name, COUNT(f.id) AS violations,
  (array_agg(f.id ORDER BY f.id) FILTER (WHERE f.id IS NOT NULL))[1:5] AS sample_ids
FROM checks c LEFT JOIN findings f USING (check_name)
GROUP BY c.check_name ORDER BY c.check_name;

-- رصيد المحفظة مقابل مجموع قيودها: في wallet-debit-reconciliation.sql، الجدول 3.

ROLLBACK;
