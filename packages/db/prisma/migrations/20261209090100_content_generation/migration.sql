-- خط توليد المقالات (القرار 125)، خامل حتى المرحلة التالية: دورات بتكلفتها بسنتات الدولار ورموزها
-- وسجل مراحل بلا بيانات شخصية، وسقف شهري ووتيرة لكل نادٍ. لا شيء يكتب الدورات في هذه المرحلة.

-- CreateTable
CREATE TABLE "content_generation_runs" (
    "id" UUID NOT NULL,
    "club_id" UUID NOT NULL,
    "status" TEXT NOT NULL,
    "cost_cents" INTEGER NOT NULL DEFAULT 0,
    "input_tokens" INTEGER NOT NULL DEFAULT 0,
    "output_tokens" INTEGER NOT NULL DEFAULT 0,
    "stage_log" JSONB NOT NULL DEFAULT '[]',
    "article_id" UUID,
    "failure_reason" TEXT,
    "started_at" TIMESTAMPTZ(3) NOT NULL,
    "finished_at" TIMESTAMPTZ(3),

    CONSTRAINT "content_generation_runs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "content_generation_settings" (
    "club_id" UUID NOT NULL,
    "monthly_cap_cents" INTEGER NOT NULL,
    "weekly_cadence" SMALLINT NOT NULL,
    "updated_by" UUID NOT NULL,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "content_generation_settings_pkey" PRIMARY KEY ("club_id")
);

-- CreateIndex
CREATE INDEX "content_generation_runs_club_id_started_at_idx" ON "content_generation_runs"("club_id", "started_at");

-- AddForeignKey
ALTER TABLE "content_generation_runs" ADD CONSTRAINT "content_generation_runs_club_id_fkey" FOREIGN KEY ("club_id") REFERENCES "clubs"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "content_generation_runs" ADD CONSTRAINT "content_generation_runs_article_id_fkey" FOREIGN KEY ("article_id") REFERENCES "blog_articles"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "content_generation_settings" ADD CONSTRAINT "content_generation_settings_club_id_fkey" FOREIGN KEY ("club_id") REFERENCES "clubs"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "content_generation_settings" ADD CONSTRAINT "content_generation_settings_updated_by_fkey" FOREIGN KEY ("updated_by") REFERENCES "staff_users"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- ═════════════ الجزء اليدوي: القيود ═════════════

ALTER TABLE "content_generation_runs"
  ADD CONSTRAINT "content_generation_runs_status_known"
    CHECK ("status" IN ('queued', 'running', 'succeeded', 'failed', 'stopped')),
  ADD CONSTRAINT "content_generation_runs_counts" CHECK ("cost_cents" >= 0 AND "input_tokens" >= 0 AND "output_tokens" >= 0),
  ADD CONSTRAINT "content_generation_runs_log_array" CHECK (jsonb_typeof("stage_log") = 'array'),
  ADD CONSTRAINT "content_generation_runs_finished"
    CHECK ("finished_at" IS NULL OR "finished_at" >= "started_at");

-- السقف لا يتجاوز ميزانية المالك (150 دولارًا شهريًا)، والوتيرة مسودة إلى سبع أسبوعيًا
ALTER TABLE "content_generation_settings"
  ADD CONSTRAINT "content_generation_settings_cap_range" CHECK ("monthly_cap_cents" BETWEEN 0 AND 15000),
  ADD CONSTRAINT "content_generation_settings_cadence_range" CHECK ("weekly_cadence" BETWEEN 1 AND 7);
