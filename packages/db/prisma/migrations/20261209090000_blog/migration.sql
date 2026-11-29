-- المدونة في القاعدة (القرارات 120–124): المقال ونسخه التي لا تتغير ومراجعها، والأشخاص (المؤلفون
-- والمراجعون الحقيقيون)، ومراجعة كل نسخة، وصور النسخ. كل جدول بنادٍ. لا حذف لشيء: البديل الأرشفة أو
-- التعطيل. شكل `doc` يفرضه مخطط zod في الموقع عند الكتابة؛ هنا الثوابت الخشنة.

-- CreateEnum
CREATE TYPE "blog_article_status" AS ENUM ('draft', 'in_review', 'approved', 'published', 'archived');

-- CreateTable
CREATE TABLE "people" (
    "id" UUID NOT NULL,
    "club_id" UUID NOT NULL,
    "slug" TEXT NOT NULL,
    "name_ar" TEXT NOT NULL,
    "name_en" TEXT NOT NULL DEFAULT '',
    "role_ar" TEXT NOT NULL,
    "role_en" TEXT NOT NULL DEFAULT '',
    "credentials_ar" TEXT NOT NULL DEFAULT '',
    "credentials_en" TEXT NOT NULL DEFAULT '',
    "bio_ar" TEXT NOT NULL DEFAULT '',
    "bio_en" TEXT NOT NULL DEFAULT '',
    "photo_asset_id" UUID,
    "can_author" BOOLEAN NOT NULL DEFAULT false,
    "can_review" BOOLEAN NOT NULL DEFAULT false,
    "active" BOOLEAN NOT NULL DEFAULT false,
    "consent" BOOLEAN NOT NULL DEFAULT false,
    "consent_recorded_at" TIMESTAMPTZ(3),
    "consent_recorded_by" UUID,
    "staff_user_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "people_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "blog_articles" (
    "id" UUID NOT NULL,
    "club_id" UUID NOT NULL,
    "slug" TEXT NOT NULL,
    "topic" TEXT NOT NULL,
    "status" "blog_article_status" NOT NULL,
    "origin" TEXT NOT NULL,
    "author_id" UUID,
    "current_version_id" UUID,
    "published_version_id" UUID,
    "first_published_at" TIMESTAMPTZ(3),
    "published_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "blog_articles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "blog_article_versions" (
    "id" UUID NOT NULL,
    "club_id" UUID NOT NULL,
    "article_id" UUID NOT NULL,
    "seq" INTEGER NOT NULL,
    "doc" JSONB NOT NULL,
    "schema_version" SMALLINT NOT NULL,
    "digest" CHAR(64) NOT NULL,
    "locales" TEXT[],
    "cover_asset_id" UUID,
    "origin" TEXT NOT NULL,
    "created_by" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "blog_article_versions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "blog_references" (
    "id" UUID NOT NULL,
    "club_id" UUID NOT NULL,
    "version_id" UUID NOT NULL,
    "position" SMALLINT NOT NULL,
    "url" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "publisher_ar" TEXT NOT NULL,
    "publisher_en" TEXT NOT NULL,
    "year" SMALLINT NOT NULL,
    "lang" TEXT,
    "accessed_on" DATE NOT NULL,
    "excerpt" TEXT NOT NULL DEFAULT '',
    "verified_at" TIMESTAMPTZ(3),
    "verified_by" UUID,

    CONSTRAINT "blog_references_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "blog_version_media" (
    "version_id" UUID NOT NULL,
    "asset_id" UUID NOT NULL,

    CONSTRAINT "blog_version_media_pkey" PRIMARY KEY ("version_id","asset_id")
);

-- CreateTable
CREATE TABLE "article_reviews" (
    "id" UUID NOT NULL,
    "club_id" UUID NOT NULL,
    "article_id" UUID NOT NULL,
    "version_id" UUID NOT NULL,
    "reviewer_id" UUID NOT NULL,
    "staff_user_id" UUID NOT NULL,
    "decision" TEXT NOT NULL,
    "checks" TEXT[],
    "notes" TEXT NOT NULL DEFAULT '',
    "created_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "article_reviews_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "people_photo_asset_id_idx" ON "people"("photo_asset_id");

-- CreateIndex
CREATE UNIQUE INDEX "people_club_id_slug_key" ON "people"("club_id", "slug");

-- CreateIndex
CREATE UNIQUE INDEX "people_staff_user_id_key" ON "people"("staff_user_id");

-- CreateIndex
CREATE UNIQUE INDEX "blog_articles_current_version_id_key" ON "blog_articles"("current_version_id");

-- CreateIndex
CREATE INDEX "blog_articles_club_id_status_idx" ON "blog_articles"("club_id", "status");

-- CreateIndex
CREATE INDEX "blog_articles_published_version_id_idx" ON "blog_articles"("published_version_id");

-- CreateIndex
CREATE UNIQUE INDEX "blog_articles_club_id_slug_key" ON "blog_articles"("club_id", "slug");

-- CreateIndex
CREATE INDEX "blog_article_versions_cover_asset_id_idx" ON "blog_article_versions"("cover_asset_id");

-- CreateIndex
CREATE UNIQUE INDEX "blog_article_versions_article_id_seq_key" ON "blog_article_versions"("article_id", "seq");

-- CreateIndex
CREATE UNIQUE INDEX "blog_references_version_id_position_key" ON "blog_references"("version_id", "position");

-- CreateIndex
CREATE INDEX "blog_version_media_asset_id_idx" ON "blog_version_media"("asset_id");

-- CreateIndex
CREATE INDEX "article_reviews_article_id_created_at_idx" ON "article_reviews"("article_id", "created_at");

-- AddForeignKey
ALTER TABLE "people" ADD CONSTRAINT "people_club_id_fkey" FOREIGN KEY ("club_id") REFERENCES "clubs"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "people" ADD CONSTRAINT "people_photo_asset_id_fkey" FOREIGN KEY ("photo_asset_id") REFERENCES "media_assets"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "people" ADD CONSTRAINT "people_staff_user_id_fkey" FOREIGN KEY ("staff_user_id") REFERENCES "staff_users"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "people" ADD CONSTRAINT "people_consent_recorded_by_fkey" FOREIGN KEY ("consent_recorded_by") REFERENCES "staff_users"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "blog_articles" ADD CONSTRAINT "blog_articles_club_id_fkey" FOREIGN KEY ("club_id") REFERENCES "clubs"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "blog_articles" ADD CONSTRAINT "blog_articles_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "people"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "blog_articles" ADD CONSTRAINT "blog_articles_current_version_id_fkey" FOREIGN KEY ("current_version_id") REFERENCES "blog_article_versions"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "blog_articles" ADD CONSTRAINT "blog_articles_published_version_id_fkey" FOREIGN KEY ("published_version_id") REFERENCES "blog_article_versions"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "blog_article_versions" ADD CONSTRAINT "blog_article_versions_club_id_fkey" FOREIGN KEY ("club_id") REFERENCES "clubs"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "blog_article_versions" ADD CONSTRAINT "blog_article_versions_article_id_fkey" FOREIGN KEY ("article_id") REFERENCES "blog_articles"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "blog_article_versions" ADD CONSTRAINT "blog_article_versions_cover_asset_id_fkey" FOREIGN KEY ("cover_asset_id") REFERENCES "media_assets"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "blog_article_versions" ADD CONSTRAINT "blog_article_versions_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "staff_users"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "blog_references" ADD CONSTRAINT "blog_references_club_id_fkey" FOREIGN KEY ("club_id") REFERENCES "clubs"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "blog_references" ADD CONSTRAINT "blog_references_version_id_fkey" FOREIGN KEY ("version_id") REFERENCES "blog_article_versions"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "blog_references" ADD CONSTRAINT "blog_references_verified_by_fkey" FOREIGN KEY ("verified_by") REFERENCES "staff_users"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "blog_version_media" ADD CONSTRAINT "blog_version_media_version_id_fkey" FOREIGN KEY ("version_id") REFERENCES "blog_article_versions"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "blog_version_media" ADD CONSTRAINT "blog_version_media_asset_id_fkey" FOREIGN KEY ("asset_id") REFERENCES "media_assets"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "article_reviews" ADD CONSTRAINT "article_reviews_club_id_fkey" FOREIGN KEY ("club_id") REFERENCES "clubs"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "article_reviews" ADD CONSTRAINT "article_reviews_article_id_fkey" FOREIGN KEY ("article_id") REFERENCES "blog_articles"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "article_reviews" ADD CONSTRAINT "article_reviews_version_id_fkey" FOREIGN KEY ("version_id") REFERENCES "blog_article_versions"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "article_reviews" ADD CONSTRAINT "article_reviews_reviewer_id_fkey" FOREIGN KEY ("reviewer_id") REFERENCES "people"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "article_reviews" ADD CONSTRAINT "article_reviews_staff_user_id_fkey" FOREIGN KEY ("staff_user_id") REFERENCES "staff_users"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- ═════════════ الجزء اليدوي: القيود والمحفّزات ═════════════

ALTER TABLE "people"
  ADD CONSTRAINT "people_slug_shape" CHECK ("slug" ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND char_length("slug") <= 60),
  ADD CONSTRAINT "people_text_limits"
    CHECK (char_length(btrim("name_ar")) BETWEEN 1 AND 80 AND char_length("name_en") <= 80
      AND char_length(btrim("role_ar")) BETWEEN 1 AND 80 AND char_length("role_en") <= 80
      AND char_length("credentials_ar") <= 300 AND char_length("credentials_en") <= 300
      AND char_length("bio_ar") <= 1200 AND char_length("bio_en") <= 1200),
  ADD CONSTRAINT "people_capacity" CHECK ("can_author" OR "can_review"),
  -- الموافقة تُسجَّل بتاريخها ومن سجّلها، وسحبها يمحوهما معًا
  ADD CONSTRAINT "people_consent_recorded"
    CHECK (("consent" AND "consent_recorded_at" IS NOT NULL AND "consent_recorded_by" IS NOT NULL)
      OR (NOT "consent" AND "consent_recorded_at" IS NULL AND "consent_recorded_by" IS NULL));

ALTER TABLE "blog_articles"
  ADD CONSTRAINT "blog_articles_slug_shape" CHECK ("slug" ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND char_length("slug") <= 100),
  ADD CONSTRAINT "blog_articles_topic_known" CHECK ("topic" IN ('choosing', 'training', 'recovery', 'nutrition')),
  ADD CONSTRAINT "blog_articles_origin_known" CHECK ("origin" IN ('manual', 'import', 'pipeline')),
  -- المنشور له نسخة ظاهرة، وما نُشر مرة له تاريخ أول نشر
  ADD CONSTRAINT "blog_articles_published_shape"
    CHECK (("status" <> 'published' OR "published_version_id" IS NOT NULL)
      AND ("published_version_id" IS NULL OR ("first_published_at" IS NOT NULL AND "published_at" IS NOT NULL)));

ALTER TABLE "blog_article_versions"
  ADD CONSTRAINT "blog_article_versions_seq_positive" CHECK ("seq" >= 1),
  ADD CONSTRAINT "blog_article_versions_doc_object" CHECK (jsonb_typeof("doc") = 'object' AND "doc" ? 'translations'),
  ADD CONSTRAINT "blog_article_versions_locales_known"
    CHECK (cardinality("locales") >= 1 AND "locales" <@ ARRAY['ar', 'en']::text[]),
  ADD CONSTRAINT "blog_article_versions_origin_known"
    CHECK (("origin" = 'staff' AND "created_by" IS NOT NULL)
      OR ("origin" IN ('import', 'pipeline') AND "created_by" IS NULL));

ALTER TABLE "blog_references"
  ADD CONSTRAINT "blog_references_position_positive" CHECK ("position" >= 1),
  ADD CONSTRAINT "blog_references_url_https" CHECK ("url" ~ '^https://[^\s/]+\.[^\s/]+(/\S*)?$'),
  ADD CONSTRAINT "blog_references_text_limits"
    CHECK (char_length(btrim("title")) BETWEEN 1 AND 400 AND char_length(btrim("publisher_ar")) BETWEEN 1 AND 300
      AND char_length(btrim("publisher_en")) BETWEEN 1 AND 300 AND char_length("excerpt") <= 1200),
  ADD CONSTRAINT "blog_references_year_range" CHECK ("year" BETWEEN 1900 AND 2100),
  ADD CONSTRAINT "blog_references_verified_pair" CHECK (("verified_at" IS NULL) = ("verified_by" IS NULL));

ALTER TABLE "article_reviews"
  ADD CONSTRAINT "article_reviews_decision_known" CHECK ("decision" IN ('approved', 'changes_requested')),
  ADD CONSTRAINT "article_reviews_checks_known"
    CHECK ("checks" <@ ARRAY['sources_verified', 'claims_within_sources', 'brand_voice']::text[]),
  ADD CONSTRAINT "article_reviews_notes_limit" CHECK (char_length("notes") <= 2000),
  -- الموافقة بالبنود الثلاثة كلها، وطلب التعديل بسبب مكتوب
  ADD CONSTRAINT "article_reviews_decision_shape"
    CHECK (("decision" = 'approved' AND cardinality("checks") = 3)
      OR ("decision" = 'changes_requested' AND btrim("notes") <> ''));

-- لا حذف للمقالات ولا للأشخاص: البديل الأرشفة والتعطيل
CREATE TRIGGER "blog_articles_forbid_delete" BEFORE DELETE ON "blog_articles"
  FOR EACH ROW EXECUTE FUNCTION "forbid_mutation"('blog_article_delete_forbidden');
CREATE TRIGGER "people_forbid_delete" BEFORE DELETE ON "people"
  FOR EACH ROW EXECUTE FUNCTION "forbid_mutation"('person_delete_forbidden');
-- النسخ والمراجعات وصور النسخ للإلحاق فقط
CREATE TRIGGER "blog_article_versions_forbid_mutation" BEFORE UPDATE OR DELETE ON "blog_article_versions"
  FOR EACH ROW EXECUTE FUNCTION "forbid_mutation"('blog_version_immutable');
CREATE TRIGGER "article_reviews_forbid_mutation" BEFORE UPDATE OR DELETE ON "article_reviews"
  FOR EACH ROW EXECUTE FUNCTION "forbid_mutation"('article_review_append_only');
CREATE TRIGGER "blog_version_media_forbid_mutation" BEFORE UPDATE OR DELETE ON "blog_version_media"
  FOR EACH ROW EXECUTE FUNCTION "forbid_mutation"('blog_version_media_immutable');

-- المرجع: نصه لا يتغير ولا يُحذف؛ التحقق البشري يُسجَّل مرة واحدة (من فارغ إلى قيمة) ولا يُسحب
CREATE FUNCTION "blog_references_guard"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' OR OLD."verified_at" IS NOT NULL OR NEW."verified_at" IS NULL
    OR (NEW."id", NEW."club_id", NEW."version_id", NEW."position", NEW."url", NEW."title",
        NEW."publisher_ar", NEW."publisher_en", NEW."year", NEW."lang", NEW."accessed_on", NEW."excerpt")
      IS DISTINCT FROM
       (OLD."id", OLD."club_id", OLD."version_id", OLD."position", OLD."url", OLD."title",
        OLD."publisher_ar", OLD."publisher_en", OLD."year", OLD."lang", OLD."accessed_on", OLD."excerpt")
  THEN
    RAISE EXCEPTION USING MESSAGE = 'blog_reference_immutable';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER "blog_references_guard" BEFORE UPDATE OR DELETE ON "blog_references"
  FOR EACH ROW EXECUTE FUNCTION "blog_references_guard"();

-- التدقيق يقبل المقالات والأشخاص وخط التوليد (إسقاط وإعادة إنشاء كالسابقات)
ALTER TABLE "audit_logs" DROP CONSTRAINT "audit_logs_entity_type_known";
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_entity_type_known"
  CHECK ("entity_type" IN ('order', 'membership', 'refund', 'assessment_request', 'payment_attempt',
    'staff_user', 'product', 'promotion', 'customer', 'club', 'manual_payment',
    'content_release', 'content_draft', 'media_asset', 'content_slide', 'tracking_integration',
    'showcase_offer', 'blog_article', 'person', 'content_generation'));
