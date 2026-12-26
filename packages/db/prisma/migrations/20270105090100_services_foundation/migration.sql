-- القرار 173: أساس الخدمات (تعليم السباحة، التدريب الشخصي، التأهيل): باقة الخدمة، حق الشراء، المدربون
-- وساعاتهم، المواعيد بطاقتها، والحجوزات. لا بيانات صحية ولا حقل نص حر (غير اسم المدرب المعروض).
--
-- الأقفال: الجدول الحي الوحيد هنا clubs (SHARE ROW EXCLUSIVE لحظي، بلا مسح، من مفاتيح جداول جديدة فارغة).
-- المفاتيح إلى orders و order_items و product_versions في ترحيلات منفصلة بعده: ترحيل يمسك جدولين حيين قد
-- يتعانق مع طلب أو تسوية جارية تمسكهما بترتيب آخر. المهلة 10 ثوانٍ: إن لم يؤخذ القفل فشل الترحيل كله.
-- النسخة القديمة من التطبيق تعمل كما هي: الجداول الجديدة لا
-- يعرفها أحد غير النسخة الجديدة. التراجع إلى النسخة القديمة آمن ما دام لا منتج من نوع service.
SET LOCAL lock_timeout = '10s';

-- ───────────── باقة الخدمة (لكل نسخة تسعير) ─────────────
CREATE TABLE "service_offers" (
  "version_id" UUID NOT NULL,
  "category" TEXT NOT NULL,
  "sessions" SMALLINT,
  "days_per_week" SMALLINT,
  "validity_days" SMALLINT NOT NULL,
  "session_minutes" SMALLINT NOT NULL,
  "private" BOOLEAN NOT NULL,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "service_offers_pkey" PRIMARY KEY ("version_id"),
  CONSTRAINT "service_offers_category_known"
    CHECK ("category" IN ('swimming', 'personal_training', 'rehab')),
  -- باقة جلسات معدودة، أو باقة مدة بأيام في الأسبوع: واحدة منهما بالضبط
  CONSTRAINT "service_offers_package_shape" CHECK (("sessions" IS NULL) <> ("days_per_week" IS NULL)),
  CONSTRAINT "service_offers_sessions_range" CHECK ("sessions" BETWEEN 1 AND 366),
  CONSTRAINT "service_offers_days_per_week_range" CHECK ("days_per_week" BETWEEN 1 AND 7),
  CONSTRAINT "service_offers_validity_range" CHECK ("validity_days" BETWEEN 1 AND 366),
  CONSTRAINT "service_offers_session_minutes_range" CHECK ("session_minutes" BETWEEN 5 AND 480),
  -- التأهيل خاص دائمًا: اسمه لا يخرج إلى منصة إعلان ولا مزوّد تقسيط ولا نظام آخر
  CONSTRAINT "service_offers_rehab_private" CHECK ("category" <> 'rehab' OR "private")
);

CREATE FUNCTION protect_service_offer() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP <> 'INSERT' THEN RAISE EXCEPTION 'service_offer_immutable'; END IF;
  IF NOT EXISTS (
    SELECT 1 FROM product_versions v JOIN products p ON p.id = v.product_id
    WHERE v.id = NEW.version_id AND p.kind::text = 'service'
  ) THEN RAISE EXCEPTION 'service_offer_product_kind'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER service_offer_integrity
BEFORE INSERT OR UPDATE OR DELETE ON service_offers FOR EACH ROW EXECUTE FUNCTION protect_service_offer();

-- ───────────── حق الشراء: صف لكل طلب خدمة ─────────────
CREATE TABLE "service_entitlements" (
  "id" UUID NOT NULL,
  "club_id" UUID NOT NULL,
  "customer_id" UUID NOT NULL,
  "order_id" UUID NOT NULL,
  "order_item_id" UUID NOT NULL,
  "item_kind" "product_kind" NOT NULL DEFAULT 'service',
  "version_id" UUID NOT NULL,
  "category" TEXT NOT NULL,
  "sessions_total" SMALLINT,
  "days_per_week" SMALLINT,
  "validity_days" SMALLINT NOT NULL,
  "session_minutes" SMALLINT NOT NULL,
  "private" BOOLEAN NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'pending',
  "order_paid_at" TIMESTAMPTZ(3),
  "valid_until" TIMESTAMPTZ(3),
  "sessions_booked" SMALLINT NOT NULL DEFAULT 0,
  "closed_at" TIMESTAMPTZ(3),
  "closed_reason" TEXT,
  "created_at" TIMESTAMPTZ(3) NOT NULL,
  "updated_at" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "service_entitlements_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "service_entitlements_order_id_key" UNIQUE ("order_id"),
  CONSTRAINT "service_entitlements_order_item_id_key" UNIQUE ("order_item_id"),
  -- هدف مفتاح الحجز: الحجز لعميل الحق نفسه
  CONSTRAINT "service_entitlements_id_customer_id_key" UNIQUE ("id", "customer_id"),
  CONSTRAINT "service_entitlements_club_id_fkey" FOREIGN KEY ("club_id")
    REFERENCES "clubs"("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT "service_entitlements_version_id_fkey" FOREIGN KEY ("version_id")
    REFERENCES "service_offers"("version_id") ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT "service_entitlements_item_kind_service" CHECK ("item_kind"::text = 'service'),
  CONSTRAINT "service_entitlements_status_known" CHECK ("status" IN ('pending', 'active', 'closed')),
  CONSTRAINT "service_entitlements_activation_complete"
    CHECK (("order_paid_at" IS NULL) = ("valid_until" IS NULL)),
  CONSTRAINT "service_entitlements_pending_unpaid" CHECK ("status" <> 'pending' OR "order_paid_at" IS NULL),
  CONSTRAINT "service_entitlements_active_paid" CHECK ("status" <> 'active' OR "order_paid_at" IS NOT NULL),
  CONSTRAINT "service_entitlements_closed_complete" CHECK (
    ("status" = 'closed') = ("closed_at" IS NOT NULL) AND ("status" = 'closed') = ("closed_reason" IS NOT NULL)),
  CONSTRAINT "service_entitlements_closed_reason_known" CHECK ("closed_reason" IN (
    'order_expired', 'order_cancelled', 'refunded', 'payment_reversed', 'staff_closed')),
  -- السدّ الأخير ضد تجاوز الجلسات تحت التزامن: العدّاد يزيده محفّز الحجز تحت قفل هذا الصف
  CONSTRAINT "service_entitlements_sessions_within_total" CHECK (
    "sessions_booked" >= 0 AND ("sessions_total" IS NULL OR "sessions_booked" <= "sessions_total"))
);
CREATE INDEX "service_entitlements_customer_status_idx" ON "service_entitlements"("customer_id", "status");
CREATE INDEX "service_entitlements_club_status_idx" ON "service_entitlements"("club_id", "status", "valid_until");

CREATE FUNCTION protect_service_entitlement() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'service_entitlement_history_immutable'; END IF;
  IF TG_OP = 'INSERT' THEN
    IF NEW.status <> 'pending' OR NEW.sessions_booked <> 0 THEN
      RAISE EXCEPTION 'service_entitlement_must_start_pending';
    END IF;
    -- اللقطة تطابق الباقة، والسطر هو السطر الأساسي للطلب في النادي نفسه
    IF NOT EXISTS (
      SELECT 1 FROM service_offers f
      JOIN order_items i ON i.id = NEW.order_item_id AND i.position = 0
        AND i.product_version_id = f.version_id
      JOIN orders o ON o.id = i.order_id AND o.club_id = NEW.club_id
      WHERE f.version_id = NEW.version_id AND f.category = NEW.category
        AND f.sessions IS NOT DISTINCT FROM NEW.sessions_total
        AND f.days_per_week IS NOT DISTINCT FROM NEW.days_per_week
        AND f.validity_days = NEW.validity_days AND f.session_minutes = NEW.session_minutes
        AND f.private = NEW.private
    ) THEN RAISE EXCEPTION 'service_entitlement_snapshot_mismatch'; END IF;
    RETURN NEW;
  END IF;
  IF (NEW.id, NEW.club_id, NEW.customer_id, NEW.order_id, NEW.order_item_id, NEW.item_kind,
      NEW.version_id, NEW.category, NEW.sessions_total, NEW.days_per_week, NEW.validity_days,
      NEW.session_minutes, NEW.private, NEW.created_at) IS DISTINCT FROM
     (OLD.id, OLD.club_id, OLD.customer_id, OLD.order_id, OLD.order_item_id, OLD.item_kind,
      OLD.version_id, OLD.category, OLD.sessions_total, OLD.days_per_week, OLD.validity_days,
      OLD.session_minutes, OLD.private, OLD.created_at) THEN
    RAISE EXCEPTION 'service_entitlement_snapshot_immutable';
  END IF;
  IF OLD.status = 'closed' THEN
    -- الإغلاق نهائي؛ يبقى مسموحًا أن ينقص العدّاد حين يُلغى حجز قديم لم يُحسم
    IF (NEW.status, NEW.order_paid_at, NEW.valid_until, NEW.closed_at, NEW.closed_reason)
       IS DISTINCT FROM
       (OLD.status, OLD.order_paid_at, OLD.valid_until, OLD.closed_at, OLD.closed_reason)
       OR NEW.sessions_booked > OLD.sessions_booked THEN
      RAISE EXCEPTION 'service_entitlement_closed_final';
    END IF;
    RETURN NEW;
  END IF;
  IF OLD.status = 'active' THEN
    IF NEW.status = 'pending'
       OR (NEW.order_paid_at, NEW.valid_until) IS DISTINCT FROM (OLD.order_paid_at, OLD.valid_until) THEN
      RAISE EXCEPTION 'service_entitlement_activation_immutable';
    END IF;
    RETURN NEW;
  END IF;
  -- من pending: التفعيل مرة واحدة بوقت الدفع، والصلاحية = وقت الدفع + أيام الباقة
  IF NEW.sessions_booked <> 0 THEN RAISE EXCEPTION 'service_entitlement_not_active'; END IF;
  IF NEW.status = 'active'
     AND NEW.valid_until IS DISTINCT FROM NEW.order_paid_at + NEW.validity_days * interval '24 hours' THEN
    RAISE EXCEPTION 'service_entitlement_validity_mismatch';
  END IF;
  IF NEW.status <> 'active' AND NEW.order_paid_at IS NOT NULL THEN
    RAISE EXCEPTION 'service_entitlement_activation_immutable';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER service_entitlement_integrity
BEFORE INSERT OR UPDATE OR DELETE ON service_entitlements
FOR EACH ROW EXECUTE FUNCTION protect_service_entitlement();

-- ───────────── الملف العام للمدرب (لا راتب ولا جوال ولا هوية) ─────────────
CREATE TABLE "service_coaches" (
  "id" UUID NOT NULL,
  "club_id" UUID NOT NULL,
  -- معرّف المستخدم في نظام علاقات العملاء حين يُربط؛ فارغ لمن أُدخل هنا فقط
  "crm_user_id" INTEGER,
  "name_ar" TEXT NOT NULL,
  "name_en" TEXT NOT NULL,
  "category" TEXT NOT NULL,
  "active" BOOLEAN NOT NULL DEFAULT false,
  "created_at" TIMESTAMPTZ(3) NOT NULL,
  "updated_at" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "service_coaches_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "service_coaches_club_crm_user_key" UNIQUE ("club_id", "crm_user_id"),
  -- هدف مفتاح الموعد: نادي المدرب وفئته
  CONSTRAINT "service_coaches_id_club_category_key" UNIQUE ("id", "club_id", "category"),
  CONSTRAINT "service_coaches_club_id_fkey" FOREIGN KEY ("club_id")
    REFERENCES "clubs"("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT "service_coaches_category_known"
    CHECK ("category" IN ('swimming', 'personal_training', 'rehab')),
  CONSTRAINT "service_coaches_crm_user_positive" CHECK ("crm_user_id" > 0),
  CONSTRAINT "service_coaches_name_length" CHECK (
    char_length(btrim("name_ar")) BETWEEN 2 AND 80 AND char_length(btrim("name_en")) BETWEEN 2 AND 80)
);
CREATE INDEX "service_coaches_club_category_idx" ON "service_coaches"("club_id", "category", "active");

-- الساعات الأسبوعية بتوقيت النادي: اليوم 0 = الأحد، والدقائق من منتصف الليل
CREATE TABLE "service_coach_hours" (
  "id" UUID NOT NULL,
  "coach_id" UUID NOT NULL,
  "weekday" SMALLINT NOT NULL,
  "start_minute" SMALLINT NOT NULL,
  "end_minute" SMALLINT NOT NULL,
  CONSTRAINT "service_coach_hours_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "service_coach_hours_coach_day_start_key" UNIQUE ("coach_id", "weekday", "start_minute"),
  CONSTRAINT "service_coach_hours_coach_id_fkey" FOREIGN KEY ("coach_id")
    REFERENCES "service_coaches"("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT "service_coach_hours_weekday_range" CHECK ("weekday" BETWEEN 0 AND 6),
  CONSTRAINT "service_coach_hours_window" CHECK (
    "start_minute" >= 0 AND "start_minute" < "end_minute" AND "end_minute" <= 1440)
);

-- استثناء يوم بعينه: غياب (اليوم كله أو نافذة) أو حضور إضافي (نافذة)
CREATE TABLE "service_coach_exceptions" (
  "id" UUID NOT NULL,
  "coach_id" UUID NOT NULL,
  "on_date" DATE NOT NULL,
  "kind" TEXT NOT NULL,
  "start_minute" SMALLINT,
  "end_minute" SMALLINT,
  CONSTRAINT "service_coach_exceptions_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "service_coach_exceptions_coach_id_fkey" FOREIGN KEY ("coach_id")
    REFERENCES "service_coaches"("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT "service_coach_exceptions_kind_known" CHECK ("kind" IN ('unavailable', 'available')),
  CONSTRAINT "service_coach_exceptions_window" CHECK (
    ("start_minute" IS NULL AND "end_minute" IS NULL AND "kind" = 'unavailable')
    OR ("start_minute" >= 0 AND "start_minute" < "end_minute" AND "end_minute" <= 1440))
);
CREATE UNIQUE INDEX "service_coach_exceptions_coach_date_window_key"
  ON "service_coach_exceptions"("coach_id", "on_date", "kind", (COALESCE("start_minute", -1)));

-- ───────────── الموعد: مدرب ووقت وطاقة ─────────────
CREATE TABLE "service_slots" (
  "id" UUID NOT NULL,
  "club_id" UUID NOT NULL,
  "coach_id" UUID NOT NULL,
  "category" TEXT NOT NULL,
  "starts_at" TIMESTAMPTZ(3) NOT NULL,
  "ends_at" TIMESTAMPTZ(3) NOT NULL,
  "capacity" SMALLINT NOT NULL,
  "booked_count" SMALLINT NOT NULL DEFAULT 0,
  "status" TEXT NOT NULL DEFAULT 'open',
  "cancelled_at" TIMESTAMPTZ(3),
  "created_at" TIMESTAMPTZ(3) NOT NULL,
  "updated_at" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "service_slots_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "service_slots_id_club_category_key" UNIQUE ("id", "club_id", "category"),
  CONSTRAINT "service_slots_coach_fkey" FOREIGN KEY ("coach_id", "club_id", "category")
    REFERENCES "service_coaches"("id", "club_id", "category") ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT "service_slots_status_known" CHECK ("status" IN ('open', 'cancelled')),
  CONSTRAINT "service_slots_cancelled_complete" CHECK (("status" = 'cancelled') = ("cancelled_at" IS NOT NULL)),
  CONSTRAINT "service_slots_window" CHECK ("ends_at" > "starts_at"),
  CONSTRAINT "service_slots_capacity_range" CHECK ("capacity" BETWEEN 1 AND 200),
  -- السدّ الأخير ضد الحجز فوق الطاقة تحت التزامن: العدّاد يزيده محفّز الحجز تحت قفل هذا الصف
  CONSTRAINT "service_slots_booked_within_capacity" CHECK ("booked_count" BETWEEN 0 AND "capacity"),
  -- الموعد لا يُلغى وعليه حجز قائم: تُلغى حجوزاته أولًا
  CONSTRAINT "service_slots_cancelled_empty" CHECK ("status" = 'open' OR "booked_count" = 0)
);
CREATE INDEX "service_slots_club_category_starts_idx" ON "service_slots"("club_id", "category", "starts_at");
CREATE INDEX "service_slots_coach_starts_idx" ON "service_slots"("coach_id", "starts_at");

CREATE FUNCTION protect_service_slot() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'service_slot_history_immutable'; END IF;
  IF TG_OP = 'INSERT' THEN
    IF NEW.status <> 'open' OR NEW.booked_count <> 0 THEN
      RAISE EXCEPTION 'service_slot_must_start_open';
    END IF;
    -- قفل صف المدرب يسلسل مواعيده: في READ COMMITTED ترى الجملة التالية ما اعتُمد قبل أخذ القفل
    PERFORM 1 FROM service_coaches c WHERE c.id = NEW.coach_id AND c.active FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'service_slot_coach_inactive'; END IF;
    IF EXISTS (
      SELECT 1 FROM service_slots s
      WHERE s.coach_id = NEW.coach_id AND s.status = 'open'
        AND s.starts_at < NEW.ends_at AND s.ends_at > NEW.starts_at
    ) THEN RAISE EXCEPTION 'service_slot_coach_overlap'; END IF;
    RETURN NEW;
  END IF;
  IF (NEW.id, NEW.club_id, NEW.coach_id, NEW.category, NEW.starts_at, NEW.ends_at, NEW.created_at)
     IS DISTINCT FROM
     (OLD.id, OLD.club_id, OLD.coach_id, OLD.category, OLD.starts_at, OLD.ends_at, OLD.created_at) THEN
    RAISE EXCEPTION 'service_slot_time_immutable';
  END IF;
  IF OLD.status = 'cancelled' AND (NEW.status, NEW.cancelled_at, NEW.capacity, NEW.booked_count)
     IS DISTINCT FROM (OLD.status, OLD.cancelled_at, OLD.capacity, OLD.booked_count) THEN
    RAISE EXCEPTION 'service_slot_cancelled_final';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER service_slot_integrity
BEFORE INSERT OR UPDATE OR DELETE ON service_slots FOR EACH ROW EXECUTE FUNCTION protect_service_slot();

-- ───────────── الحجز ─────────────
CREATE TABLE "service_bookings" (
  "id" UUID NOT NULL,
  "club_id" UUID NOT NULL,
  "entitlement_id" UUID NOT NULL,
  "slot_id" UUID NOT NULL,
  "customer_id" UUID NOT NULL,
  "category" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'booked',
  "cancelled_at" TIMESTAMPTZ(3),
  "cancel_reason" TEXT,
  "created_at" TIMESTAMPTZ(3) NOT NULL,
  "updated_at" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "service_bookings_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "service_bookings_entitlement_fkey" FOREIGN KEY ("entitlement_id", "customer_id")
    REFERENCES "service_entitlements"("id", "customer_id") ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT "service_bookings_slot_fkey" FOREIGN KEY ("slot_id", "club_id", "category")
    REFERENCES "service_slots"("id", "club_id", "category") ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT "service_bookings_status_known"
    CHECK ("status" IN ('booked', 'attended', 'no_show', 'cancelled')),
  CONSTRAINT "service_bookings_cancelled_complete" CHECK (
    ("status" = 'cancelled') = ("cancelled_at" IS NOT NULL)
    AND ("status" = 'cancelled') = ("cancel_reason" IS NOT NULL)),
  CONSTRAINT "service_bookings_cancel_reason_known" CHECK ("cancel_reason" IN (
    'customer', 'staff', 'slot_cancelled', 'entitlement_closed'))
);
-- العميل لا يحجز الموعد نفسه مرتين
CREATE UNIQUE INDEX "service_bookings_slot_customer_live_key"
  ON "service_bookings"("slot_id", "customer_id") WHERE "status" <> 'cancelled';
CREATE INDEX "service_bookings_entitlement_idx" ON "service_bookings"("entitlement_id", "status");
CREATE INDEX "service_bookings_customer_idx" ON "service_bookings"("customer_id", "status");
CREATE INDEX "service_bookings_slot_idx" ON "service_bookings"("slot_id", "status");

-- يوم الرياض وأول أسبوعه (الأحد) للحظة
CREATE FUNCTION service_riyadh_day(at timestamptz) RETURNS date LANGUAGE sql IMMUTABLE AS $$
  SELECT (at AT TIME ZONE 'Asia/Riyadh')::date
$$;
CREATE FUNCTION service_riyadh_week(at timestamptz) RETURNS date LANGUAGE sql IMMUTABLE AS $$
  SELECT service_riyadh_day(at) - EXTRACT(DOW FROM service_riyadh_day(at))::int
$$;

CREATE FUNCTION protect_service_booking() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  e service_entitlements%ROWTYPE;
  s service_slots%ROWTYPE;
  -- نهاية المدة المشتراة قبل أي تمديد: ما بعدها أيام أضافها إلغاء النادي، للحجز التعويضي وحده
  paid_until timestamptz;
BEGIN
  IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'service_booking_history_immutable'; END IF;
  IF TG_OP = 'UPDATE' THEN
    IF (NEW.id, NEW.club_id, NEW.entitlement_id, NEW.slot_id, NEW.customer_id, NEW.category,
        NEW.created_at) IS DISTINCT FROM
       (OLD.id, OLD.club_id, OLD.entitlement_id, OLD.slot_id, OLD.customer_id, OLD.category,
        OLD.created_at) THEN
      RAISE EXCEPTION 'service_booking_identity_immutable';
    END IF;
    IF NEW.status = OLD.status THEN
      IF (NEW.cancelled_at, NEW.cancel_reason) IS DISTINCT FROM (OLD.cancelled_at, OLD.cancel_reason) THEN
        RAISE EXCEPTION 'service_booking_invalid_transition';
      END IF;
      RETURN NEW;
    END IF;
    -- booked ← حضر / لم يحضر / أُلغي، وتصحيح بين حضر ولم يحضر. الملغى نهائي.
    IF NOT (OLD.status = 'booked'
        OR (OLD.status IN ('attended', 'no_show') AND NEW.status IN ('attended', 'no_show'))) THEN
      RAISE EXCEPTION 'service_booking_invalid_transition';
    END IF;
    IF NEW.status = 'cancelled' THEN
      -- الترتيب الثابت: الحق ثم الموعد
      UPDATE service_entitlements SET sessions_booked = sessions_booked - 1, updated_at = NEW.updated_at
        WHERE id = NEW.entitlement_id;
      UPDATE service_slots SET booked_count = booked_count - 1, updated_at = NEW.updated_at
        WHERE id = NEW.slot_id;
    END IF;
    RETURN NEW;
  END IF;

  IF NEW.status <> 'booked' THEN RAISE EXCEPTION 'service_booking_must_start_booked'; END IF;
  -- قفل صف العميل يسلسل حجوزاته (FOR NO KEY UPDATE لا يحجب طلبًا جديدًا له)
  PERFORM 1 FROM customers c WHERE c.id = NEW.customer_id FOR NO KEY UPDATE;
  UPDATE service_entitlements SET sessions_booked = sessions_booked + 1, updated_at = NEW.created_at
    WHERE id = NEW.entitlement_id AND status = 'active' AND club_id = NEW.club_id
    RETURNING * INTO e;
  IF NOT FOUND THEN RAISE EXCEPTION 'service_booking_entitlement_not_active'; END IF;
  UPDATE service_slots SET booked_count = booked_count + 1, updated_at = NEW.created_at
    WHERE id = NEW.slot_id AND status = 'open'
    RETURNING * INTO s;
  IF NOT FOUND THEN RAISE EXCEPTION 'service_booking_slot_not_open'; END IF;
  IF e.category <> NEW.category THEN RAISE EXCEPTION 'service_booking_category_mismatch'; END IF;
  IF s.starts_at >= e.valid_until THEN RAISE EXCEPTION 'service_booking_after_validity'; END IF;
  -- طلب استُرد كله لا يُحجز عليه حتى لو نُسي إغلاق حقه
  IF NOT EXISTS (
    SELECT 1 FROM orders o WHERE o.id = e.order_id
      AND o.status::text IN ('paid', 'fulfilled', 'partially_refunded')
  ) THEN RAISE EXCEPTION 'service_booking_order_not_settled'; END IF;
  IF EXISTS (
    SELECT 1 FROM service_bookings b JOIN service_slots t ON t.id = b.slot_id
    WHERE b.customer_id = NEW.customer_id AND b.status <> 'cancelled'
      AND t.starts_at < s.ends_at AND t.ends_at > s.starts_at
  ) THEN RAISE EXCEPTION 'service_booking_customer_overlap'; END IF;
  paid_until := e.order_paid_at + e.validity_days * interval '24 hours';
  -- باقة الجلسات: الحجوزات في الأيام المضافة لا تتجاوز ما ألغاه النادي في المدة المشتراة
  IF e.sessions_total IS NOT NULL AND s.starts_at >= paid_until AND (
    SELECT count(*) FILTER (WHERE b.status <> 'cancelled' AND t.starts_at >= paid_until) + 1
        > count(*) FILTER (WHERE b.cancel_reason IN ('club', 'slot_cancelled') AND t.starts_at < paid_until)
    FROM service_bookings b JOIN service_slots t ON t.id = b.slot_id
    WHERE b.entitlement_id = NEW.entitlement_id
  ) THEN RAISE EXCEPTION 'service_booking_makeup_only'; END IF;
  IF e.days_per_week IS NOT NULL THEN
    -- باقة المدة: موعد واحد في اليوم، وأيام الأسبوع لا تتجاوز عدد الباقة (الأسبوع يبدأ الأحد بتوقيت الرياض)
    IF EXISTS (
      SELECT 1 FROM service_bookings b JOIN service_slots t ON t.id = b.slot_id
      WHERE b.entitlement_id = NEW.entitlement_id AND b.status <> 'cancelled'
        AND service_riyadh_day(t.starts_at) = service_riyadh_day(s.starts_at)
    ) THEN RAISE EXCEPTION 'service_booking_daily_limit'; END IF;
    -- ما ألغاه النادي ولم يُحجز بدله في أسبوعه رصيد لحجز واحد فوق حد أسبوع لاحق. الأسبوع الزائد يستهلك
    -- الرصيد، وكل حجز بعد المدة المشتراة يستهلك رصيدًا (وإلغاؤه يعيده بخروجه، فلا يُعدّ رصيدًا ثانيًا).
    -- المجموع المتراكم لا ينزل تحت الصفر (الصيغة نفسها في isWithinWeeklyLimit).
    IF EXISTS (
      SELECT 1 FROM (
        SELECT sum(CASE WHEN w.live > e.days_per_week THEN e.days_per_week - w.live
            ELSE least(w.cancelled, e.days_per_week - w.live) END - w.makeups) OVER (ORDER BY w.week) AS balance
        FROM (
          SELECT x.week, count(*) FILTER (WHERE x.live AND x.starts_at < paid_until) AS live,
            count(*) FILTER (WHERE x.live AND x.starts_at >= paid_until) AS makeups,
            count(*) FILTER (WHERE NOT x.live AND x.starts_at < paid_until) AS cancelled
          FROM (
            SELECT service_riyadh_week(t.starts_at) AS week, t.starts_at, b.status <> 'cancelled' AS live
            FROM service_bookings b JOIN service_slots t ON t.id = b.slot_id
            WHERE b.entitlement_id = NEW.entitlement_id
              AND (b.status <> 'cancelled' OR b.cancel_reason IN ('club', 'slot_cancelled'))
            UNION ALL SELECT service_riyadh_week(s.starts_at), s.starts_at, true
          ) x GROUP BY x.week
        ) w
      ) totals WHERE totals.balance < 0
    ) THEN
      IF s.starts_at >= paid_until THEN RAISE EXCEPTION 'service_booking_makeup_only'; END IF;
      RAISE EXCEPTION 'service_booking_weekly_limit';
    END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER service_booking_integrity
BEFORE INSERT OR UPDATE OR DELETE ON service_bookings FOR EACH ROW EXECUTE FUNCTION protect_service_booking();

-- ───────────── إعدادات الخدمات للنادي ─────────────
-- مهلة إلغاء العميل قبل الموعد بالدقائق. لا صف أو NULL = لم يحسمها المالك، فلا إلغاء ذاتي للعميل.
CREATE TABLE "service_settings" (
  "club_id" UUID NOT NULL,
  "cancel_window_minutes" INTEGER,
  "updated_at" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "service_settings_pkey" PRIMARY KEY ("club_id"),
  CONSTRAINT "service_settings_club_id_fkey" FOREIGN KEY ("club_id")
    REFERENCES "clubs"("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT "service_settings_cancel_window_range" CHECK ("cancel_window_minutes" BETWEEN 0 AND 20160)
);
