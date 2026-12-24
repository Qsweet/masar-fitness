-- سدود أخيرة في القاعدة لقواعد كان يفرضها الكود وحده (EA-048، EA-082 جزئيًا، ENG-077).
-- المراجعة والأدلة: docs/engineering/DATABASE_REVIEW_2026-12.md.
--
-- آمن على أي بيانات قائمة: لا يمسح جدولًا ولا يعيد كتابة صف ولا يرفض صفًا موجودًا. كل قيد NOT VALID (يفحص الكتابة
-- الجديدة وحدها)، والمحفّزات تقارن الكتابة الجديدة بما كُتب في معاملتها، لا بتاريخ المحفظة. التثبيت (VALIDATE)
-- خطوة لاحقة بعد استعلامات الكشف في docs/audit/sql/integrity-detection.sql.
-- الصورة القديمة تكتب ما يقبله كل قيد هنا؛ يختلف عليها شيء واحد: مطالبة تتجاوز سقف عرض تُرفض بدل أن تصدر.
-- إن انتهت مهلة القفل: prisma migrate resolve --rolled-back 20261226130000_integrity_backstops ثم migrate deploy.
BEGIN;
SET LOCAL lock_timeout = '60s';

-- كل الجداول تُقفل معًا أو لا يُقفل منها شيء. لا ترتيب ثابتًا يصلح: إضافة الرصيد تقرأ الدفتر ثم تقفل المحفظة، والدفع
-- من المحفظة يعكسهما، والمطالبة تقرأ الاستفادات ثم تكتب المخزون. فالقفل NOWAIT، والفشل يتراجع عمّا نيل منه قبل
-- الانتظار (كتلة EXCEPTION)، فلا ينتظر الترحيل وهو يمسك قفلًا ولا يقع تعانق. السقف 60 ثانية كبقية الترحيلات.
DO $$
DECLARE
  deadline timestamptz := clock_timestamp() + interval '60 seconds';
BEGIN
  LOOP
    BEGIN
      LOCK TABLE "customers" IN SHARE ROW EXCLUSIVE MODE NOWAIT;
      LOCK TABLE "wallet_accounts", "wallet_ledger_entries", "wallet_topups", "partner_code_pool",
        "partner_redemptions" IN ACCESS EXCLUSIVE MODE NOWAIT;
      EXIT;
    EXCEPTION WHEN lock_not_available THEN
      IF clock_timestamp() >= deadline THEN
        RAISE;
      END IF;
    END;
    PERFORM pg_sleep(0.05);
  END LOOP;
END;
$$;

-- T14: سقف عرض الشريك يُعاد عدّه تحت قفل صف العرض عند كل إدراج (نمط T4)، فلا يُتجاوز ولو تخطّى الكود قفله.
-- كل استفادة تُعدّ مهما كانت حالتها: القسيمة المستعملة استهلكت حصتها. العرض بلا سقف لا يُقفل ولا يُعدّ.
CREATE FUNCTION "partner_redemptions_cap"() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  cap integer;
BEGIN
  SELECT max_redemptions INTO cap FROM "partner_offers" WHERE id = NEW.offer_id;
  IF cap IS NULL THEN
    RETURN NEW;
  END IF;
  SELECT max_redemptions INTO cap FROM "partner_offers" WHERE id = NEW.offer_id FOR NO KEY UPDATE;
  IF (SELECT count(*) FROM "partner_redemptions" WHERE offer_id = NEW.offer_id) >= cap THEN
    RAISE EXCEPTION 'partner_offer_redemption_limit'
      USING ERRCODE = 'check_violation', CONSTRAINT = 'partner_offer_redemption_limit';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER "partner_redemptions_cap" BEFORE INSERT ON "partner_redemptions"
  FOR EACH ROW EXECUTE FUNCTION "partner_redemptions_cap"();

-- T15: قيد الدفتر يحمل رصيد محفظته نفسه لحظة كتابته. الكود يحدّث الرصيد ثم يكتب القيد تحت قفل المحفظة.
CREATE FUNCTION "wallet_ledger_matches_account"() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  account record;
BEGIN
  SELECT balance_minor, bonus_balance_minor INTO account FROM "wallet_accounts" WHERE id = NEW.wallet_id;
  IF NOT FOUND THEN
    RETURN NEW; -- المفتاح الأجنبي يرفضه
  END IF;
  IF (NEW.balance_after_minor, NEW.bonus_balance_after_minor)
     IS DISTINCT FROM (account.balance_minor, account.bonus_balance_minor) THEN
    RAISE EXCEPTION 'wallet_ledger_balance_mismatch';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER "wallet_ledger_matches_account" BEFORE INSERT ON "wallet_ledger_entries"
  FOR EACH ROW EXECUTE FUNCTION "wallet_ledger_matches_account"();

-- T16: لا يتغير رصيد بلا قيد. يُفحص عند COMMIT (مؤجَّل: الرصيد يسبق قيده)، ويطلب قيدًا يحمل الرصيد الحالي.
-- لا يثبت أن الرصيد مجموع القيود: ذلك في docs/audit/sql/wallet-debit-reconciliation.sql.
CREATE FUNCTION "wallet_balance_requires_entry"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM "wallet_accounts" w
    WHERE w.id = NEW.id AND NOT EXISTS (
      SELECT 1 FROM "wallet_ledger_entries" e
      WHERE e.wallet_id = w.id AND e.balance_after_minor = w.balance_minor
        AND e.bonus_balance_after_minor = w.bonus_balance_minor)
  ) THEN
    RAISE EXCEPTION 'wallet_balance_without_entry';
  END IF;
  RETURN NULL;
END;
$$;
CREATE CONSTRAINT TRIGGER "wallet_balance_requires_entry" AFTER UPDATE ON "wallet_accounts"
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW
  WHEN ((OLD.balance_minor, OLD.bonus_balance_minor) IS DISTINCT FROM (NEW.balance_minor, NEW.bonus_balance_minor))
  EXECUTE FUNCTION "wallet_balance_requires_entry"();

-- إشارة القيد من نوعه. admin_adjustment خارج القاعدة: قد يُحتاج إلى تسوية سالبة بقرار المالك.
ALTER TABLE "wallet_ledger_entries" ADD CONSTRAINT "wallet_ledger_entry_sign" CHECK (
  CASE "entry_kind"
    WHEN 'order_debit' THEN "amount_minor" <= 0 AND "bonus_amount_minor" <= 0
    WHEN 'admin_adjustment' THEN TRUE
    ELSE "amount_minor" >= 0 AND "bonus_amount_minor" >= 0
  END) NOT VALID;

ALTER TABLE "wallet_topups" ADD CONSTRAINT "wallet_topups_settled_state"
  CHECK (("status" = 'settled') = ("settled_at" IS NOT NULL)) NOT VALID;

ALTER TABLE "partner_redemptions" ADD CONSTRAINT "partner_redemptions_redeemed_state"
  CHECK (("status" = 'redeemed') = ("redeemed_at" IS NOT NULL)) NOT VALID;

ALTER TABLE "partner_code_pool" ADD CONSTRAINT "partner_code_pool_claim_complete"
  CHECK (("claimed_at" IS NULL) = ("claimed_by_customer_id" IS NULL)) NOT VALID;

-- مرجع العميل على الكود المسحوب كان بلا مفتاح أجنبي (EA-082). حذف العملاء ممنوع بمحفّز، فالمفتاح بلا فهرس.
ALTER TABLE "partner_code_pool" ADD CONSTRAINT "partner_code_pool_claimed_by_customer_id_fkey"
  FOREIGN KEY ("claimed_by_customer_id") REFERENCES "customers"("id")
  ON DELETE RESTRICT ON UPDATE RESTRICT NOT VALID;

COMMIT;
