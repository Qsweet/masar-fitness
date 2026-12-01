-- CreateTable
CREATE TABLE "digital_offers" (
    "version_id" UUID NOT NULL,
    "access_days" SMALLINT NOT NULL,
    "terms_version" TEXT NOT NULL,
    "content" JSONB NOT NULL,
    "approved_by_id" UUID NOT NULL,
    "approved_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "digital_offers_pkey" PRIMARY KEY ("version_id")
);

-- CreateTable
CREATE TABLE "digital_enrollments" (
    "order_id" UUID NOT NULL,
    "version_id" UUID NOT NULL,
    "email" TEXT NOT NULL,
    "terms_accepted_at" TIMESTAMPTZ(3) NOT NULL,
    "granted_at" TIMESTAMPTZ(3),
    "expires_at" TIMESTAMPTZ(3),
    "profile" JSONB,
    "profile_revision" INTEGER NOT NULL DEFAULT 0,
    "survey_completed_at" TIMESTAMPTZ(3),
    "reminder_time" TEXT,

    CONSTRAINT "digital_enrollments_pkey" PRIMARY KEY ("order_id")
);

-- CreateTable
CREATE TABLE "digital_auth_proofs" (
    "digest" CHAR(64) NOT NULL,
    "order_id" UUID NOT NULL,
    "purpose" TEXT NOT NULL,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "consumed_at" TIMESTAMPTZ(3),

    CONSTRAINT "digital_auth_proofs_pkey" PRIMARY KEY ("digest")
);

-- CreateTable
CREATE TABLE "digital_activity" (
    "order_id" UUID NOT NULL,
    "activity_key" TEXT NOT NULL,
    "started_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completed_at" TIMESTAMPTZ(3),

    CONSTRAINT "digital_activity_pkey" PRIMARY KEY ("order_id","activity_key")
);

-- CreateTable
CREATE TABLE "digital_measures" (
    "order_id" UUID NOT NULL,
    "recorded_on" TEXT NOT NULL,
    "sealed_value" TEXT NOT NULL,

    CONSTRAINT "digital_measures_pkey" PRIMARY KEY ("order_id","recorded_on")
);

-- CreateTable
CREATE TABLE "digital_delivery" (
    "order_id" UUID NOT NULL,
    "target" TEXT NOT NULL,
    "state" TEXT NOT NULL DEFAULT 'pending',
    "external_ref" TEXT,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "digital_delivery_pkey" PRIMARY KEY ("order_id","target")
);

-- CreateIndex
CREATE INDEX "digital_enrollments_email_granted_at_idx" ON "digital_enrollments"("email", "granted_at");

-- CreateIndex
CREATE UNIQUE INDEX "digital_enrollments_order_id_version_id_key" ON "digital_enrollments"("order_id", "version_id");

-- CreateIndex
CREATE INDEX "digital_auth_proofs_order_id_idx" ON "digital_auth_proofs"("order_id");

-- CreateIndex
CREATE INDEX "digital_auth_proofs_expires_at_idx" ON "digital_auth_proofs"("expires_at");

-- CreateIndex
CREATE INDEX "digital_delivery_target_state_updated_at_idx" ON "digital_delivery"("target", "state", "updated_at");

-- CreateIndex
CREATE UNIQUE INDEX "order_items_order_id_product_version_id_key" ON "order_items"("order_id", "product_version_id");

-- AddForeignKey
ALTER TABLE "digital_offers" ADD CONSTRAINT "digital_offers_version_id_fkey" FOREIGN KEY ("version_id") REFERENCES "product_versions"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "digital_offers" ADD CONSTRAINT "digital_offers_approved_by_id_fkey" FOREIGN KEY ("approved_by_id") REFERENCES "staff_users"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "digital_enrollments" ADD CONSTRAINT "digital_enrollments_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "digital_enrollments" ADD CONSTRAINT "digital_enrollments_order_id_version_id_fkey" FOREIGN KEY ("order_id", "version_id") REFERENCES "order_items"("order_id", "product_version_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "digital_enrollments" ADD CONSTRAINT "digital_enrollments_version_id_fkey" FOREIGN KEY ("version_id") REFERENCES "digital_offers"("version_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "digital_auth_proofs" ADD CONSTRAINT "digital_auth_proofs_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "digital_enrollments"("order_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "digital_activity" ADD CONSTRAINT "digital_activity_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "digital_enrollments"("order_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "digital_measures" ADD CONSTRAINT "digital_measures_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "digital_enrollments"("order_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "digital_delivery" ADD CONSTRAINT "digital_delivery_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "digital_enrollments"("order_id") ON DELETE RESTRICT ON UPDATE CASCADE;


ALTER TABLE digital_offers ADD CONSTRAINT digital_offer_values CHECK (
  access_days > 0 AND length(terms_version) BETWEEN 1 AND 80 AND jsonb_typeof(content) = 'object'
);
ALTER TABLE digital_enrollments ADD CONSTRAINT digital_access_dates CHECK (
  (granted_at IS NULL AND expires_at IS NULL) OR
  (granted_at IS NOT NULL AND expires_at IS NOT NULL AND expires_at > granted_at)
);
ALTER TABLE digital_auth_proofs ADD CONSTRAINT digital_auth_purpose CHECK (purpose IN ('claim', 'session'));
ALTER TABLE digital_delivery ADD CONSTRAINT digital_delivery_target CHECK (target IN ('nadaro', 'daftra', 'activation'));
ALTER TABLE digital_delivery ADD CONSTRAINT digital_delivery_state CHECK (state IN ('pending', 'sending', 'received', 'review'));

CREATE FUNCTION protect_digital_offer() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP <> 'INSERT' THEN RAISE EXCEPTION 'Digital offer is immutable'; END IF;
  IF NOT EXISTS (
    SELECT 1 FROM product_versions v
    JOIN products p ON p.id = v.product_id
    JOIN staff_users u ON u.club_id = p.club_id
    WHERE v.id = NEW.version_id AND p.kind = 'digital_program'
      AND u.id = NEW.approved_by_id AND u.status = 'active'
  ) THEN RAISE EXCEPTION 'Invalid digital offer approval'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER digital_offer_integrity
BEFORE INSERT OR UPDATE OR DELETE ON digital_offers FOR EACH ROW EXECUTE FUNCTION protect_digital_offer();

CREATE FUNCTION protect_digital_enrollment() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'Enrollment order history is immutable'; END IF;
  IF TG_OP = 'UPDATE' AND
    (NEW.order_id, NEW.version_id, NEW.email, NEW.terms_accepted_at) IS DISTINCT FROM
    (OLD.order_id, OLD.version_id, OLD.email, OLD.terms_accepted_at) THEN
    RAISE EXCEPTION 'Enrollment terms are immutable';
  END IF;
  IF TG_OP = 'UPDATE' AND OLD.granted_at IS NOT NULL AND
    (NEW.granted_at, NEW.expires_at) IS DISTINCT FROM (OLD.granted_at, OLD.expires_at) THEN
    RAISE EXCEPTION 'Granted dates are immutable';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM orders o JOIN digital_offers offer ON offer.version_id = NEW.version_id
    JOIN order_items i ON i.order_id = o.id AND i.position = 0 AND i.product_version_id = offer.version_id
    WHERE o.id = NEW.order_id AND i.kind = 'digital_program'
      AND offer.approved_at <= NEW.terms_accepted_at AND o.created_at = NEW.terms_accepted_at
      AND (NEW.granted_at IS NULL OR (o.paid_at = NEW.granted_at
        AND NEW.expires_at = o.paid_at + offer.access_days * interval '24 hours'))
  ) THEN RAISE EXCEPTION 'Enrollment must match verified order and offer'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER digital_enrollment_integrity
BEFORE INSERT OR UPDATE OR DELETE ON digital_enrollments FOR EACH ROW EXECUTE FUNCTION protect_digital_enrollment();
