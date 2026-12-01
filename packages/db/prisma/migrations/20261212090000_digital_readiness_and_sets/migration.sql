-- CreateTable: التقييم الصباحي المشفّر لمؤشر التعافي والنوم (AES-256-GCM)
CREATE TABLE "digital_readiness" (
    "order_id" UUID NOT NULL,
    "recorded_on" TEXT NOT NULL,
    "sealed_payload" TEXT NOT NULL,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "digital_readiness_pkey" PRIMARY KEY ("order_id","recorded_on")
);

-- CreateTable: سجل الجولات التدريبية لحساب الحمل التراكمي (بأعشار الكيلوغرام كعدد صحيح بلا كسور)
CREATE TABLE "digital_workout_sets" (
    "order_id" UUID NOT NULL,
    "activity_key" TEXT NOT NULL,
    "block_index" SMALLINT NOT NULL,
    "set_number" SMALLINT NOT NULL,
    "reps" SMALLINT NOT NULL,
    "weight_tenths" INTEGER NOT NULL,
    "rpe" SMALLINT NOT NULL,
    "completed_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "digital_workout_sets_pkey" PRIMARY KEY ("order_id","activity_key","block_index","set_number")
);

-- CreateIndex
CREATE INDEX "digital_workout_sets_order_id_completed_at_idx" ON "digital_workout_sets"("order_id", "completed_at");

-- AddForeignKey
ALTER TABLE "digital_readiness" ADD CONSTRAINT "digital_readiness_order_id_fkey"
FOREIGN KEY ("order_id") REFERENCES "digital_enrollments"("order_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "digital_workout_sets" ADD CONSTRAINT "digital_workout_sets_order_id_fkey"
FOREIGN KEY ("order_id") REFERENCES "digital_enrollments"("order_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Check constraints
ALTER TABLE "digital_readiness" ADD CONSTRAINT "digital_readiness_date_shape"
CHECK ("recorded_on" ~ '^\d{4}-\d{2}-\d{2}$' AND length("sealed_payload") BETWEEN 16 AND 4096);

ALTER TABLE "digital_workout_sets" ADD CONSTRAINT "digital_workout_sets_bounds"
CHECK (
  "block_index" >= 0
  AND "set_number" BETWEEN 1 AND 20
  AND "reps" BETWEEN 1 AND 500
  AND "weight_tenths" BETWEEN 0 AND 10000
  AND "rpe" BETWEEN 1 AND 10
);
