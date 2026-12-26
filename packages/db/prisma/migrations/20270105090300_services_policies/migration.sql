-- القرار 174: سياسات المالك 2027 على أساس الخدمات. كل الجداول هنا من ترحيل 20270105090100 وما زالت
-- فارغة (العلم مغلق)، فلا مسح ولا قفل على جدول قائم فيه بيانات.
SET LOCAL lock_timeout = '10s';

-- سقف النظام للحصة 35 مشاركًا. الطاقة يحددها المشغّل لكل موعد، ولا قيمة افتراضية.
ALTER TABLE "service_slots" DROP CONSTRAINT "service_slots_capacity_range";
ALTER TABLE "service_slots"
  ADD CONSTRAINT "service_slots_capacity_ceiling" CHECK ("capacity" BETWEEN 1 AND 35);

-- نافذة المدرب قد تعبر منتصف الليل (08:00-01:00): النهاية حتى 24 ساعة بعد البداية، بدقائق يوم البداية.
ALTER TABLE "service_coach_hours" DROP CONSTRAINT "service_coach_hours_window";
ALTER TABLE "service_coach_hours" ADD CONSTRAINT "service_coach_hours_window_span" CHECK (
  "start_minute" >= 0 AND "start_minute" < 1440
  AND "end_minute" > "start_minute" AND "end_minute" <= "start_minute" + 1440);
ALTER TABLE "service_coach_exceptions" DROP CONSTRAINT "service_coach_exceptions_window";
ALTER TABLE "service_coach_exceptions" ADD CONSTRAINT "service_coach_exceptions_window_span" CHECK (
  ("start_minute" IS NULL AND "end_minute" IS NULL AND "kind" = 'unavailable')
  OR ("start_minute" >= 0 AND "start_minute" < 1440
      AND "end_minute" > "start_minute" AND "end_minute" <= "start_minute" + 1440));

-- نافذة حصص الفئة اليومية بتوقيت النادي (السباحة مع مدرب 13:00-22:00). بلا صف تسري نافذة المالك في المجال.
CREATE TABLE "service_lesson_windows" (
  "club_id" UUID NOT NULL,
  "category" TEXT NOT NULL,
  "start_minute" SMALLINT NOT NULL,
  "end_minute" SMALLINT NOT NULL,
  "updated_at" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "service_lesson_windows_pkey" PRIMARY KEY ("club_id", "category"),
  CONSTRAINT "service_lesson_windows_club_id_fkey" FOREIGN KEY ("club_id")
    REFERENCES "clubs"("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT "service_lesson_windows_category_known"
    CHECK ("category" IN ('swimming', 'personal_training', 'rehab')),
  CONSTRAINT "service_lesson_windows_span" CHECK (
    "start_minute" >= 0 AND "start_minute" < 1440
    AND "end_minute" > "start_minute" AND "end_minute" <= "start_minute" + 1440)
);

-- لا إلغاء من العميل لحصة مؤكدة: تزول مهلة الإلغاء وسبب «العميل». «club»: تعذّر على النادي تقديم الحصة.
ALTER TABLE "service_bookings" DROP CONSTRAINT "service_bookings_cancel_reason_known";
ALTER TABLE "service_bookings" ADD CONSTRAINT "service_bookings_cancel_reason_listed" CHECK (
  "cancel_reason" IN ('staff', 'club', 'slot_cancelled', 'entitlement_closed'));
ALTER TABLE "service_settings" DROP CONSTRAINT "service_settings_cancel_window_range";
ALTER TABLE "service_settings" DROP COLUMN "cancel_window_minutes";

-- تأكيد المالك أن التأهيل الرياضي ضمن ترخيص المنشأة والمدرب: من أكّد ومتى. غائب افتراضًا، فلا يُباع تأهيل.
ALTER TABLE "service_settings"
  ADD COLUMN "rehab_licence_confirmed_by" UUID,
  ADD COLUMN "rehab_licence_confirmed_at" TIMESTAMPTZ(3),
  ADD CONSTRAINT "service_settings_rehab_licence_by_fkey" FOREIGN KEY ("rehab_licence_confirmed_by")
    REFERENCES "staff_users"("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
  ADD CONSTRAINT "service_settings_rehab_licence_complete" CHECK (
    ("rehab_licence_confirmed_by" IS NULL) = ("rehab_licence_confirmed_at" IS NULL));

-- الصلاحية تُمدّ إلى الأمام فقط والحق مفعّل (إلغاء النادي لحصة). لا تقصير ولا تغيير لوقت الدفع.
CREATE OR REPLACE FUNCTION protect_service_entitlement() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'service_entitlement_history_immutable'; END IF;
  IF TG_OP = 'INSERT' THEN
    IF NEW.status <> 'pending' OR NEW.sessions_booked <> 0 THEN
      RAISE EXCEPTION 'service_entitlement_must_start_pending';
    END IF;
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
    IF (NEW.status, NEW.order_paid_at, NEW.valid_until, NEW.closed_at, NEW.closed_reason)
       IS DISTINCT FROM
       (OLD.status, OLD.order_paid_at, OLD.valid_until, OLD.closed_at, OLD.closed_reason)
       OR NEW.sessions_booked > OLD.sessions_booked THEN
      RAISE EXCEPTION 'service_entitlement_closed_final';
    END IF;
    RETURN NEW;
  END IF;
  IF OLD.status = 'active' THEN
    IF NEW.status = 'pending' OR NEW.order_paid_at IS DISTINCT FROM OLD.order_paid_at
       OR NEW.valid_until IS NULL OR NEW.valid_until < OLD.valid_until
       OR (NEW.status = 'closed' AND NEW.valid_until <> OLD.valid_until) THEN
      RAISE EXCEPTION 'service_entitlement_activation_immutable';
    END IF;
    RETURN NEW;
  END IF;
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

-- تبديل مدرب موعد مفتوح يحفظ حجوزاته: الحق للنادي لا للمدرب. البديل مفعّل ومن الفئة نفسها (المفتاح
-- المركّب) وبلا تداخل مع مواعيده، تحت قفل صفه. الوقت لا يتغير.
CREATE OR REPLACE FUNCTION protect_service_slot() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'service_slot_history_immutable'; END IF;
  IF TG_OP = 'INSERT' THEN
    IF NEW.status <> 'open' OR NEW.booked_count <> 0 THEN
      RAISE EXCEPTION 'service_slot_must_start_open';
    END IF;
  ELSE
    IF (NEW.id, NEW.club_id, NEW.category, NEW.starts_at, NEW.ends_at, NEW.created_at)
       IS DISTINCT FROM
       (OLD.id, OLD.club_id, OLD.category, OLD.starts_at, OLD.ends_at, OLD.created_at) THEN
      RAISE EXCEPTION 'service_slot_time_immutable';
    END IF;
    IF OLD.status = 'cancelled'
       AND (NEW.status, NEW.cancelled_at, NEW.capacity, NEW.booked_count, NEW.coach_id)
       IS DISTINCT FROM (OLD.status, OLD.cancelled_at, OLD.capacity, OLD.booked_count, OLD.coach_id) THEN
      RAISE EXCEPTION 'service_slot_cancelled_final';
    END IF;
    IF NEW.coach_id = OLD.coach_id THEN RETURN NEW; END IF;
  END IF;
  -- قفل صف المدرب يسلسل مواعيده: في READ COMMITTED ترى الجملة التالية ما اعتُمد قبل أخذ القفل
  PERFORM 1 FROM service_coaches c WHERE c.id = NEW.coach_id AND c.active FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'service_slot_coach_inactive'; END IF;
  IF EXISTS (
    SELECT 1 FROM service_slots s
    WHERE s.coach_id = NEW.coach_id AND s.status = 'open' AND s.id <> NEW.id
      AND s.starts_at < NEW.ends_at AND s.ends_at > NEW.starts_at
  ) THEN RAISE EXCEPTION 'service_slot_coach_overlap'; END IF;
  RETURN NEW;
END $$;
