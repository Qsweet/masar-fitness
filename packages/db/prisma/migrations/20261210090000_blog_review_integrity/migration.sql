-- سلامة المراجعة (القرارات 127–129، المراجعة المستقلة لـ a015b79..8a7e8db):
-- 1) الموضوع والمؤلف في النسخة نفسها: يُراجَعان معها، والموقع يقرأ ما في النسخة المنشورة.
-- 2) حساب المراجع لا يُعاد توجيهه بعد أن وقّع مراجعة.
-- 3) لا تفريغ للجداول التي للإلحاق فقط (كـ showcase_offers و content_release_media).

-- AlterTable: يُضاف العمود فارغًا ثم يُملأ من المقال قبل NOT NULL
ALTER TABLE "blog_article_versions" ADD COLUMN "author_id" UUID,
ADD COLUMN "topic" TEXT;

-- النسخ لا تتغير (محفّز): يُعطَّل لملء العمودين الجديدين وحدهما من مقالها، ثم يُعاد
ALTER TABLE "blog_article_versions" DISABLE TRIGGER "blog_article_versions_forbid_mutation";
UPDATE "blog_article_versions" v SET "topic" = a."topic", "author_id" = a."author_id"
  FROM "blog_articles" a WHERE a."id" = v."article_id";
ALTER TABLE "blog_article_versions" ENABLE TRIGGER "blog_article_versions_forbid_mutation";

ALTER TABLE "blog_article_versions" ALTER COLUMN "topic" SET NOT NULL;

-- CreateIndex
CREATE INDEX "blog_article_versions_author_id_idx" ON "blog_article_versions"("author_id");

-- AddForeignKey
ALTER TABLE "blog_article_versions" ADD CONSTRAINT "blog_article_versions_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "people"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- ═════════════ الجزء اليدوي ═════════════

ALTER TABLE "blog_article_versions"
  ADD CONSTRAINT "blog_article_versions_topic_known"
    CHECK ("topic" IN ('choosing', 'training', 'recovery', 'nutrition'));

-- الحساب الموقّع لا يُعاد توجيهه بعد أول مراجعة: المراجعات تبقى منسوبة إلى صاحبها
CREATE FUNCTION "people_staff_link_guard"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW."staff_user_id" IS DISTINCT FROM OLD."staff_user_id"
    AND EXISTS (SELECT 1 FROM "article_reviews" r WHERE r."reviewer_id" = OLD."id") THEN
    RAISE EXCEPTION USING MESSAGE = 'person_staff_link_locked';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER "people_staff_link_guard" BEFORE UPDATE ON "people"
  FOR EACH ROW EXECUTE FUNCTION "people_staff_link_guard"();

-- لا تفريغ للإلحاقي ولا للمراجع (يعطّلها resetCommerceTables على قاعدة الاختبار وحدها)
CREATE TRIGGER "blog_article_versions_forbid_truncate" BEFORE TRUNCATE ON "blog_article_versions"
  FOR EACH STATEMENT EXECUTE FUNCTION "forbid_mutation"('blog_version_immutable');
CREATE TRIGGER "blog_references_forbid_truncate" BEFORE TRUNCATE ON "blog_references"
  FOR EACH STATEMENT EXECUTE FUNCTION "forbid_mutation"('blog_reference_immutable');
CREATE TRIGGER "blog_version_media_forbid_truncate" BEFORE TRUNCATE ON "blog_version_media"
  FOR EACH STATEMENT EXECUTE FUNCTION "forbid_mutation"('blog_version_media_immutable');
CREATE TRIGGER "article_reviews_forbid_truncate" BEFORE TRUNCATE ON "article_reviews"
  FOR EACH STATEMENT EXECUTE FUNCTION "forbid_mutation"('article_review_append_only');
