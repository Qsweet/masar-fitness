-- عروض الواجهة (القرارات 116–118): عرض للموقع العام يديره موظف المبيعات بصلاحيات العروض، بلا سعر
-- مكتوب. السعر يُحسب من الباقة المربوطة وعرض التسعير بمحرك السلة نفسه، والمربوط بعرض تسعير لا نافذة
-- له: نافذته نافذة ذلك العرض، فيختفي من الموقع في اللحظة التي يتوقف فيها خصمه.

-- CreateEnum
CREATE TYPE "showcase_cta" AS ENUM ('buy', 'whatsapp');

-- CreateTable
CREATE TABLE "showcase_offers" (
    "id" UUID NOT NULL,
    "club_id" UUID NOT NULL,
    "title_ar" TEXT NOT NULL,
    "title_en" TEXT NOT NULL,
    "description_ar" TEXT NOT NULL DEFAULT '',
    "description_en" TEXT NOT NULL DEFAULT '',
    "badge_ar" TEXT NOT NULL DEFAULT '',
    "badge_en" TEXT NOT NULL DEFAULT '',
    "image_asset_id" UUID,
    "cta" "showcase_cta" NOT NULL,
    "whatsapp_message_ar" TEXT NOT NULL DEFAULT '',
    "whatsapp_message_en" TEXT NOT NULL DEFAULT '',
    "product_id" UUID,
    "promotion_id" UUID,
    "show_price" BOOLEAN NOT NULL DEFAULT false,
    "starts_at" TIMESTAMPTZ(3),
    "ends_at" TIMESTAMPTZ(3),
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "visible" BOOLEAN NOT NULL DEFAULT false,
    "seed_key" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "showcase_offers_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "showcase_offers_club_id_seed_key_key" ON "showcase_offers"("club_id", "seed_key");

-- CreateIndex
CREATE INDEX "showcase_offers_club_id_visible_sort_order_idx" ON "showcase_offers"("club_id", "visible", "sort_order");

-- CreateIndex
CREATE INDEX "showcase_offers_image_asset_id_idx" ON "showcase_offers"("image_asset_id");

-- CreateIndex
CREATE INDEX "showcase_offers_product_id_idx" ON "showcase_offers"("product_id");

-- CreateIndex
CREATE INDEX "showcase_offers_promotion_id_idx" ON "showcase_offers"("promotion_id");

-- AddForeignKey
ALTER TABLE "showcase_offers" ADD CONSTRAINT "showcase_offers_club_id_fkey" FOREIGN KEY ("club_id") REFERENCES "clubs"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "showcase_offers" ADD CONSTRAINT "showcase_offers_image_asset_id_fkey" FOREIGN KEY ("image_asset_id") REFERENCES "media_assets"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "showcase_offers" ADD CONSTRAINT "showcase_offers_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "showcase_offers" ADD CONSTRAINT "showcase_offers_promotion_id_fkey" FOREIGN KEY ("promotion_id") REFERENCES "promotions"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;


-- القواعد المترابطة (يفحصها المجال قبل الكتابة؛ هذه سدّها الاحتياطي)
ALTER TABLE "showcase_offers"
  ADD CONSTRAINT "showcase_offers_title_shape"
    CHECK (char_length(btrim("title_ar")) BETWEEN 1 AND 80 AND char_length(btrim("title_en")) BETWEEN 1 AND 80),
  ADD CONSTRAINT "showcase_offers_text_limits"
    CHECK (char_length("description_ar") <= 280 AND char_length("description_en") <= 280
      AND char_length("badge_ar") <= 24 AND char_length("badge_en") <= 24
      AND char_length("whatsapp_message_ar") <= 300 AND char_length("whatsapp_message_en") <= 300),
  -- زر الشراء لباقة؛ وزر واتساب برسالته باللغتين، وزر الشراء بلا رسالة
  ADD CONSTRAINT "showcase_offers_cta_shape"
    CHECK (("cta" = 'buy' AND "product_id" IS NOT NULL
        AND "whatsapp_message_ar" = '' AND "whatsapp_message_en" = '')
      OR ("cta" = 'whatsapp' AND "whatsapp_message_ar" <> '' AND "whatsapp_message_en" <> '')),
  -- المربوط بعرض تسعير: لباقة، وبلا نافذة خاصة. غير المربوط: له بداية، والنهاية بعدها
  ADD CONSTRAINT "showcase_offers_window_shape"
    CHECK (("promotion_id" IS NOT NULL AND "product_id" IS NOT NULL
        AND "starts_at" IS NULL AND "ends_at" IS NULL)
      OR ("promotion_id" IS NULL AND "starts_at" IS NOT NULL
        AND ("ends_at" IS NULL OR "ends_at" > "starts_at"))),
  -- السعر من باقة. لا «للشخص»: الدفع لكل شخص سعر الباقة كاملًا (القرار 119)
  ADD CONSTRAINT "showcase_offers_price_shape" CHECK (NOT "show_price" OR "product_id" IS NOT NULL),
  -- مفتاح ثابت لعرض أنشأه النظام (عرض الأصدقاء)، لا يكتبه الموظف
  ADD CONSTRAINT "showcase_offers_seed_key_shape" CHECK ("seed_key" IS NULL OR "seed_key" ~ '^[a-z]{3,32}$'),
  ADD CONSTRAINT "showcase_offers_sort_range" CHECK ("sort_order" BETWEEN 0 AND 999);

-- لا حذف ولا تفريغ: البديل الإخفاء (الحذف من اللوحة غير موجود أصلًا). التفريغ كـcontent_release_media
CREATE TRIGGER "showcase_offers_forbid_delete" BEFORE DELETE ON "showcase_offers"
  FOR EACH ROW EXECUTE FUNCTION "forbid_mutation"('showcase_offer_delete_forbidden');
CREATE TRIGGER "showcase_offers_forbid_truncate" BEFORE TRUNCATE ON "showcase_offers"
  FOR EACH STATEMENT EXECUTE FUNCTION "forbid_mutation"('showcase_offer_delete_forbidden');

-- التدقيق يقبل عروض الواجهة (إسقاط وإعادة إنشاء كالسابقات)
ALTER TABLE "audit_logs" DROP CONSTRAINT "audit_logs_entity_type_known";
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_entity_type_known"
  CHECK ("entity_type" IN ('order', 'membership', 'refund', 'assessment_request', 'payment_attempt',
    'staff_user', 'product', 'promotion', 'customer', 'club', 'manual_payment',
    'content_release', 'content_draft', 'media_asset', 'content_slide', 'tracking_integration',
    'showcase_offer'));

-- عرض الأصدقاء القديم (كان قسمًا مكتوبًا في الكود بمفتاح home.sections.friendsOffer) عرضَ واجهة لكل نادٍ
-- بالمفتاح الثابت 'friends' (القراران 118 و119): زر واتساب بلا سعر (3,999 لم يُؤكَّد، القرار 101).
-- ظهوره من مفتاحه في آخر إصدار منشور للنادي (false إن غاب)، وعنوانه وشارته ووصفه من تجاوزات ذلك
-- الإصدار إن وُجدت، فلا يختفي قسم منشور ولا يتغير نصه عند النشر. الدالة مصدر واحد: يستدعيها هذا الترحيل
-- وبذرة المعاينة، ولا تكرر عرضًا موجودًا.
CREATE FUNCTION "showcase_seed_friends"(target uuid) RETURNS void LANGUAGE plpgsql AS $$
DECLARE
  snap jsonb;
  t jsonb;
BEGIN
  IF EXISTS (SELECT 1 FROM "showcase_offers" WHERE "club_id" = target AND "seed_key" = 'friends') THEN
    RETURN;
  END IF;
  SELECT "snapshot" INTO snap FROM "content_releases" WHERE "club_id" = target ORDER BY "seq" DESC LIMIT 1;
  t := COALESCE(snap->'texts', '{}'::jsonb);
  INSERT INTO "showcase_offers" ("id", "club_id", "seed_key", "title_ar", "title_en", "description_ar",
    "description_en", "badge_ar", "badge_en", "cta", "whatsapp_message_ar", "whatsapp_message_en",
    "starts_at", "visible")
  VALUES (gen_random_uuid(), target, 'friends',
    left(COALESCE(t->'friends.title'->'ar'->>'value', 'اشترك مع اثنين من أصدقائك'), 80),
    left(COALESCE(t->'friends.title'->'en'->>'value', 'Join with two friends'), 80),
    left(COALESCE(t->'friends.lead'->'ar'->>'value', 'اسأل عن العرض وشروطه عبر واتساب النادي.'), 280),
    left(COALESCE(t->'friends.lead'->'en'->>'value', 'Ask about the offer and its terms on the club''s WhatsApp.'), 280),
    left(COALESCE(t->'friends.eyebrow'->'ar'->>'value', 'عرض الأصدقاء'), 24),
    left(COALESCE(t->'friends.eyebrow'->'en'->>'value', 'Friends offer'), 24),
    'whatsapp',
    'مرحبًا، نحن ثلاثة أصدقاء ونرغب في عرض الأصدقاء.',
    'Hello, we''re three friends and we''d like the friends offer.',
    now(),
    COALESCE(jsonb_typeof(snap->'settings'->'home.sections'->'friendsOffer') = 'boolean'
      AND (snap->'settings'->'home.sections'->>'friendsOffer')::boolean, false));
END $$;

SELECT "showcase_seed_friends"("id") FROM "clubs";
