-- القرار 184: التجربة المجانية ليلا ستارت. ستة جداول جديدة فارغة. الجدول الحي الوحيد هنا digital_offers
-- (SHARE ROW EXCLUSIVE لحظةً للمفتاح الأجنبي، بلا مسح لأن الجدول المُحيل فارغ).
--
-- إضافة فقط: لا عمود ولا قيد ولا محفّز على جداول الاشتراك المدفوع، ولا صف قائم يتغير. الصورة القديمة لا تعرف
-- هذه الجداول وتعمل كما كانت. التجربة ليست طلبًا ولا اشتراكًا: لا فاتورة ولا دفع ولا بيع يُسجَّل لها.
-- إن انتهت مهلة القفل لا يتغير شيء: prisma migrate resolve --rolled-back 20270108090000_digital_trials ثم migrate deploy.
BEGIN;
SET LOCAL lock_timeout = '10s';

-- تجربة واحدة لكل بريد مثبت: القيد الفريد هو الحكم، فنقرتان معًا تبدآن تجربة واحدة.
CREATE TABLE "digital_trials" (
    "id" UUID NOT NULL,
    "email" TEXT NOT NULL,
    "version_id" UUID NOT NULL,
    "days" SMALLINT NOT NULL,
    "started_at" TIMESTAMPTZ(3) NOT NULL,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "sealed_profile" TEXT,
    "profile_revision" INTEGER NOT NULL DEFAULT 0,
    "survey_completed_at" TIMESTAMPTZ(3),
    "offers_consented_at" TIMESTAMPTZ(3),
    "first_completed_at" TIMESTAMPTZ(3),
    "erased_at" TIMESTAMPTZ(3),
    "merged_at" TIMESTAMPTZ(3),

    CONSTRAINT "digital_trials_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "digital_trials_email_normalized"
      CHECK ("email" = lower(btrim("email")) AND char_length("email") BETWEEN 3 AND 254),
    CONSTRAINT "digital_trials_days_range" CHECK ("days" BETWEEN 1 AND 7),
    CONSTRAINT "digital_trials_expiry_is_exact"
      CHECK ("expires_at" = "started_at" + "days" * INTERVAL '24 hours')
);
CREATE UNIQUE INDEX "digital_trials_email_key" ON "digital_trials"("email");
CREATE INDEX "digital_trials_expires_at_idx" ON "digital_trials"("expires_at");

-- الرابط يحمل البريد لا التجربة: لا تجربة قبل فتحه. لا يُحفظ من الرمز إلا بصمته.
CREATE TABLE "digital_trial_links" (
    "digest" CHAR(64) NOT NULL,
    "email" TEXT NOT NULL,
    "offers_consent" BOOLEAN NOT NULL,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "consumed_at" TIMESTAMPTZ(3),

    CONSTRAINT "digital_trial_links_pkey" PRIMARY KEY ("digest")
);
CREATE INDEX "digital_trial_links_expires_at_idx" ON "digital_trial_links"("expires_at");

CREATE TABLE "digital_trial_sessions" (
    "digest" CHAR(64) NOT NULL,
    "trial_id" UUID NOT NULL,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "digital_trial_sessions_pkey" PRIMARY KEY ("digest")
);
CREATE INDEX "digital_trial_sessions_trial_id_idx" ON "digital_trial_sessions"("trial_id");

CREATE TABLE "digital_trial_activity" (
    "trial_id" UUID NOT NULL,
    "activity_key" TEXT NOT NULL,
    "started_at" TIMESTAMPTZ(3) NOT NULL,
    "completed_at" TIMESTAMPTZ(3),

    CONSTRAINT "digital_trial_activity_pkey" PRIMARY KEY ("trial_id", "activity_key")
);

CREATE TABLE "digital_trial_sets" (
    "trial_id" UUID NOT NULL,
    "activity_key" TEXT NOT NULL,
    "block_index" SMALLINT NOT NULL,
    "set_number" SMALLINT NOT NULL,
    "reps" SMALLINT NOT NULL,
    "weight_tenths" INTEGER NOT NULL,
    "rpe" SMALLINT NOT NULL,
    "completed_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "digital_trial_sets_pkey" PRIMARY KEY ("trial_id", "activity_key", "block_index", "set_number")
);

-- رسالتان على الأكثر لكل تجربة: المفتاح هو الحد. due_at لا يتغير بإعادة المحاولة، فيُعرف به ما فات وقته.
CREATE TABLE "digital_trial_mails" (
    "trial_id" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "state" TEXT NOT NULL DEFAULT 'pending',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "due_at" TIMESTAMPTZ(3) NOT NULL,
    "next_attempt_at" TIMESTAMPTZ(3) NOT NULL,
    "claim_token" UUID,
    "attempted_at" TIMESTAMPTZ(3),
    "sent_at" TIMESTAMPTZ(3),
    "last_status" INTEGER,
    "last_reason" TEXT,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "digital_trial_mails_pkey" PRIMARY KEY ("trial_id", "kind"),
    CONSTRAINT "digital_trial_mails_kind_known" CHECK ("kind" IN ('welcome', 'ending')),
    CONSTRAINT "digital_trial_mails_state_known"
      CHECK ("state" IN ('pending', 'sending', 'sent', 'review', 'skipped')),
    CONSTRAINT "digital_trial_mails_claim_matches_state"
      CHECK (("state" = 'sending') = ("claim_token" IS NOT NULL))
);
CREATE INDEX "digital_trial_mails_state_next_attempt_at_idx" ON "digital_trial_mails"("state", "next_attempt_at");

ALTER TABLE "digital_trials" ADD CONSTRAINT "digital_trials_version_id_fkey"
  FOREIGN KEY ("version_id") REFERENCES "digital_offers"("version_id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "digital_trial_sessions" ADD CONSTRAINT "digital_trial_sessions_trial_id_fkey"
  FOREIGN KEY ("trial_id") REFERENCES "digital_trials"("id") ON DELETE CASCADE ON UPDATE RESTRICT;
ALTER TABLE "digital_trial_activity" ADD CONSTRAINT "digital_trial_activity_trial_id_fkey"
  FOREIGN KEY ("trial_id") REFERENCES "digital_trials"("id") ON DELETE CASCADE ON UPDATE RESTRICT;
ALTER TABLE "digital_trial_sets" ADD CONSTRAINT "digital_trial_sets_trial_id_fkey"
  FOREIGN KEY ("trial_id") REFERENCES "digital_trials"("id") ON DELETE CASCADE ON UPDATE RESTRICT;
ALTER TABLE "digital_trial_mails" ADD CONSTRAINT "digital_trial_mails_trial_id_fkey"
  FOREIGN KEY ("trial_id") REFERENCES "digital_trials"("id") ON DELETE CASCADE ON UPDATE RESTRICT;

-- صاحب التجربة ومدتها لا يتغيران بعد البدء: لا تمديد ولا نقل إلى بريد آخر، ولا رجوع عن حذف أو نقل.
CREATE FUNCTION "protect_digital_trial"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF ROW(NEW."id", NEW."email", NEW."version_id", NEW."days", NEW."started_at", NEW."expires_at")
     IS DISTINCT FROM
     ROW(OLD."id", OLD."email", OLD."version_id", OLD."days", OLD."started_at", OLD."expires_at") THEN
    RAISE EXCEPTION 'digital_trial_terms_immutable' USING ERRCODE = 'check_violation';
  END IF;
  IF (OLD."erased_at" IS NOT NULL AND NEW."erased_at" IS NULL)
     OR (OLD."merged_at" IS NOT NULL AND NEW."merged_at" IS NULL) THEN
    RAISE EXCEPTION 'digital_trial_closure_immutable' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER "digital_trials_protect" BEFORE UPDATE ON "digital_trials"
  FOR EACH ROW EXECUTE FUNCTION "protect_digital_trial"();
COMMIT;
