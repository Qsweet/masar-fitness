-- خط توليد المقالات (القرارات 130–137): قائمة الموضوعات، وربط الدورة بموضوعها ومن طلبها، ودورة واحدة
-- جارية لكل نادٍ، ولغة الإنجليزية في الإعداد، وفحص المرجع الآلي منفصلًا عن تحقق الإنسان، وعلم الإفصاح عن
-- المساعدة الآلية في النسخة، ووسوم الصور ونصها البديل لاختيار الغلاف.

-- CreateTable
CREATE TABLE "content_topics" (
    "id" UUID NOT NULL,
    "club_id" UUID NOT NULL,
    "title_idea" TEXT NOT NULL,
    "intent" TEXT NOT NULL,
    "target_keyword" TEXT NOT NULL,
    "locale" TEXT NOT NULL DEFAULT 'ar',
    "blog_topic" TEXT NOT NULL,
    "priority" SMALLINT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'queued',
    "attempts" SMALLINT NOT NULL DEFAULT 0,
    "article_id" UUID,
    "created_by" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "content_topics_pkey" PRIMARY KEY ("id")
);

-- AlterTable
ALTER TABLE "content_generation_runs" ADD COLUMN "topic_id" UUID,
ADD COLUMN "trigger" TEXT NOT NULL DEFAULT 'timer',
ADD COLUMN "requested_by" UUID;

-- AlterTable
ALTER TABLE "content_generation_settings" ADD COLUMN "include_english" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "blog_references" ADD COLUMN "machine_checked_at" TIMESTAMPTZ(3);

-- AlterTable
ALTER TABLE "blog_article_versions" ADD COLUMN "ai_assisted" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "media_assets" ADD COLUMN "tags" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
ADD COLUMN "alt_ar" TEXT NOT NULL DEFAULT '';

-- CreateIndex
CREATE UNIQUE INDEX "content_topics_club_id_target_keyword_key" ON "content_topics"("club_id", "target_keyword");

-- CreateIndex
CREATE INDEX "content_topics_club_id_status_priority_idx" ON "content_topics"("club_id", "status", "priority");

-- CreateIndex
CREATE INDEX "content_generation_runs_topic_id_idx" ON "content_generation_runs"("topic_id");

-- AddForeignKey
ALTER TABLE "content_topics" ADD CONSTRAINT "content_topics_club_id_fkey" FOREIGN KEY ("club_id") REFERENCES "clubs"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "content_topics" ADD CONSTRAINT "content_topics_article_id_fkey" FOREIGN KEY ("article_id") REFERENCES "blog_articles"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "content_topics" ADD CONSTRAINT "content_topics_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "staff_users"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "content_generation_runs" ADD CONSTRAINT "content_generation_runs_topic_id_fkey" FOREIGN KEY ("topic_id") REFERENCES "content_topics"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "content_generation_runs" ADD CONSTRAINT "content_generation_runs_requested_by_fkey" FOREIGN KEY ("requested_by") REFERENCES "staff_users"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- ═════════════ الجزء اليدوي: القيود ═════════════

ALTER TABLE "content_topics"
  ADD CONSTRAINT "content_topics_intent_known" CHECK ("intent" IN ('informational', 'decision', 'local')),
  ADD CONSTRAINT "content_topics_locale_known" CHECK ("locale" IN ('ar', 'en')),
  ADD CONSTRAINT "content_topics_blog_topic_known"
    CHECK ("blog_topic" IN ('choosing', 'training', 'recovery', 'nutrition')),
  ADD CONSTRAINT "content_topics_priority_range" CHECK ("priority" BETWEEN 1 AND 5),
  ADD CONSTRAINT "content_topics_status_known"
    CHECK ("status" IN ('queued', 'drafted', 'duplicate', 'failed', 'archived')),
  ADD CONSTRAINT "content_topics_attempts_range" CHECK ("attempts" BETWEEN 0 AND 10),
  ADD CONSTRAINT "content_topics_text_limits"
    CHECK (char_length(btrim("title_idea")) BETWEEN 1 AND 160
      AND char_length(btrim("target_keyword")) BETWEEN 1 AND 80),
  -- «كُتبت» يعني مقالًا ناتجًا، وغيرها بلا مقال
  ADD CONSTRAINT "content_topics_drafted_article"
    CHECK (("status" = 'drafted') = ("article_id" IS NOT NULL));

ALTER TABLE "content_generation_runs"
  ADD CONSTRAINT "content_generation_runs_trigger_known" CHECK ("trigger" IN ('timer', 'manual')),
  ADD CONSTRAINT "content_generation_runs_manual_requester"
    CHECK (("trigger" = 'manual') = ("requested_by" IS NOT NULL));

-- دورة جارية واحدة لكل نادٍ (سد احتياطي خلف القفل الاستشاري)
CREATE UNIQUE INDEX "content_generation_runs_one_running" ON "content_generation_runs"("club_id")
  WHERE "status" = 'running';

-- النسخة من خط التوليد مُفصَح عنها دائمًا
ALTER TABLE "blog_article_versions"
  ADD CONSTRAINT "blog_article_versions_pipeline_disclosed" CHECK ("origin" <> 'pipeline' OR "ai_assisted");

ALTER TABLE "media_assets"
  ADD CONSTRAINT "media_assets_tags_limits" CHECK (cardinality("tags") <= 12),
  ADD CONSTRAINT "media_assets_alt_limit" CHECK (char_length("alt_ar") <= 200);

-- المرجع: الفحص الآلي جزء من نصه الثابت؛ التحقق البشري وحده يُسجَّل لاحقًا (مرة واحدة)
CREATE OR REPLACE FUNCTION "blog_references_guard"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' OR OLD."verified_at" IS NOT NULL OR NEW."verified_at" IS NULL
    OR (NEW."id", NEW."club_id", NEW."version_id", NEW."position", NEW."url", NEW."title",
        NEW."publisher_ar", NEW."publisher_en", NEW."year", NEW."lang", NEW."accessed_on", NEW."excerpt",
        NEW."machine_checked_at")
      IS DISTINCT FROM
       (OLD."id", OLD."club_id", OLD."version_id", OLD."position", OLD."url", OLD."title",
        OLD."publisher_ar", OLD."publisher_en", OLD."year", OLD."lang", OLD."accessed_on", OLD."excerpt",
        OLD."machine_checked_at")
  THEN
    RAISE EXCEPTION USING MESSAGE = 'blog_reference_immutable';
  END IF;
  RETURN NEW;
END $$;
