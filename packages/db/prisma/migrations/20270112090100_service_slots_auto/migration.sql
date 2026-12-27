-- القرار 189: أي المواعيد أنشأها النظام من ساعات المدرب، وأيها أغلقه النظام نفسه حين تغيّرت الساعات. إضافي: عمودان
-- بقيمة افتراضية ثابتة، فكل موعد قائم يبقى يدويًا. الجدول الحي الوحيد service_slots، ومسح القيد عليه لحظي.
SET LOCAL lock_timeout = '10s';

ALTER TABLE "service_slots"
  ADD COLUMN "auto" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "closed_auto" BOOLEAN NOT NULL DEFAULT false,
  -- ما أغلقه النظام يُعاد إن عادت الساعات؛ وما ألغاه موظف لا يُعاد أبدًا
  ADD CONSTRAINT "service_slots_closed_auto_state"
    CHECK (NOT "closed_auto" OR ("auto" AND "status" = 'cancelled'));

-- الموعد التلقائي الذي لا حجز عليه يُحذف حين لا تعود الساعات تشمله. ما حُجز يومًا يحميه مفتاح service_bookings
-- (RESTRICT) ولو أُلغي حجزه، والموعد اليدوي لا يُحذف كما كان. اليدوي لا يصير تلقائيًا، فلا يُحذف بالالتفاف.
CREATE OR REPLACE FUNCTION protect_service_slot() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF NOT OLD.auto OR OLD.booked_count <> 0 THEN
      RAISE EXCEPTION 'service_slot_history_immutable';
    END IF;
    RETURN OLD;
  END IF;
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
    IF NEW.auto AND NOT OLD.auto THEN RAISE EXCEPTION 'service_slot_manual_immutable'; END IF;
    IF OLD.status = 'cancelled'
       AND (NEW.status, NEW.cancelled_at, NEW.capacity, NEW.booked_count, NEW.coach_id, NEW.auto, NEW.closed_auto)
       IS DISTINCT FROM
       (OLD.status, OLD.cancelled_at, OLD.capacity, OLD.booked_count, OLD.coach_id, OLD.auto, OLD.closed_auto) THEN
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
