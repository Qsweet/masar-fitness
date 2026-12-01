-- CreateTable: تتبع الماء والبروتين اليومي للمشترك
CREATE TABLE "digital_hydration" (
    "order_id" UUID NOT NULL,
    "recorded_on" TEXT NOT NULL,
    "water_cups" SMALLINT NOT NULL DEFAULT 0,
    "protein_grams" SMALLINT NOT NULL DEFAULT 0,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "digital_hydration_pkey" PRIMARY KEY ("order_id","recorded_on")
);

-- CreateTable: حالات الأسئلة خارج المكتبة وإحالة المدرب المختص (AZM-09)
CREATE TABLE "digital_support_cases" (
    "id" UUID NOT NULL,
    "order_id" UUID NOT NULL,
    "question" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'open',
    "answer" TEXT,
    "scope" TEXT NOT NULL DEFAULT 'private',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "resolved_at" TIMESTAMPTZ(3),

    CONSTRAINT "digital_support_cases_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "digital_support_cases_order_id_created_at_idx" ON "digital_support_cases"("order_id", "created_at");

-- AddForeignKey
ALTER TABLE "digital_hydration" ADD CONSTRAINT "digital_hydration_order_id_fkey"
FOREIGN KEY ("order_id") REFERENCES "digital_enrollments"("order_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "digital_support_cases" ADD CONSTRAINT "digital_support_cases_order_id_fkey"
FOREIGN KEY ("order_id") REFERENCES "digital_enrollments"("order_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Check constraints
ALTER TABLE "digital_hydration" ADD CONSTRAINT "digital_hydration_bounds"
CHECK (
  "recorded_on" ~ '^\d{4}-\d{2}-\d{2}$'
  AND "water_cups" BETWEEN 0 AND 30
  AND "protein_grams" BETWEEN 0 AND 400
);

ALTER TABLE "digital_support_cases" ADD CONSTRAINT "digital_support_cases_values"
CHECK (
  length(trim("question")) BETWEEN 4 AND 500
  AND "status" IN ('open', 'answered', 'closed')
  AND "scope" IN ('private', 'public')
);
