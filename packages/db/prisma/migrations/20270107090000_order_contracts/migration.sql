-- القرار 183: توقيع العقد قبل الدفع. جدولان جديدان فارغان. الجدول الحي الوحيد هنا orders (SHARE ROW EXCLUSIVE
-- لحظةً للمفتاح الأجنبي، بلا مسح لأن الجدول المُحيل فارغ).
--
-- إضافة فقط: لا عمود جديد على orders ولا صف قائم يتغير، ولا يُختلق توقيع لطلب سابق. الصورة القديمة لا تعرف
-- الجدولين وتُنشئ طلباتها كما كانت.
-- إن انتهت مهلة القفل لا يتغير شيء: prisma migrate resolve --rolled-back 20270107090000_order_contracts ثم migrate deploy.
BEGIN;
SET LOCAL lock_timeout = '10s';

-- نص كل عقد وُقّع، مرة واحدة لكل نسخة. القاعدة نفسها تتحقق أن النسخة بصمة النص، فلا يُحفظ نص ببصمة غيره.
CREATE TABLE "contract_texts" (
    "version" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "contract_texts_pkey" PRIMARY KEY ("version"),
    CONSTRAINT "contract_texts_version_is_digest"
      CHECK ("version" = encode(sha256(convert_to("content", 'UTF8')), 'hex'))
);

-- توقيع واحد لكل طلب. طلب بلا صف: لم يكن العقد منشورًا حين أُنشئ.
CREATE TABLE "order_contracts" (
    "order_id" UUID NOT NULL,
    "brand" TEXT NOT NULL,
    "contract_version" TEXT NOT NULL,
    "signer_name" TEXT NOT NULL,
    "signed_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "order_contracts_pkey" PRIMARY KEY ("order_id"),
    CONSTRAINT "order_contracts_brand_known" CHECK ("brand" IN ('club', 'yalla')),
    CONSTRAINT "order_contracts_signer_name_shape"
      CHECK ("signer_name" = btrim("signer_name") AND char_length("signer_name") BETWEEN 2 AND 120)
);

ALTER TABLE "order_contracts" ADD CONSTRAINT "order_contracts_contract_version_fkey"
  FOREIGN KEY ("contract_version") REFERENCES "contract_texts"("version") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "order_contracts" ADD CONSTRAINT "order_contracts_order_id_fkey"
  FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

CREATE INDEX "order_contracts_contract_version_idx" ON "order_contracts"("contract_version");

-- دليل لا يُعدَّل ولا يُحذف
CREATE TRIGGER "contract_texts_forbid_mutation" BEFORE UPDATE OR DELETE ON "contract_texts"
  FOR EACH ROW EXECUTE FUNCTION "forbid_mutation"('contract_text_immutable');
CREATE TRIGGER "order_contracts_forbid_mutation" BEFORE UPDATE OR DELETE ON "order_contracts"
  FOR EACH ROW EXECUTE FUNCTION "forbid_mutation"('order_contract_immutable');
COMMIT;
