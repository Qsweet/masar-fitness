-- القرار 189: خدمة المدرب تتغير ما دام لا موعد مفتوحًا له لم ينتهِ. الموعد وحجزه يحفظان خدمتهما بأنفسهما، فالتاريخ لا
-- يحتاج أن يطابق خدمة المدرب اليوم. المفتاح المركّب بالخدمة كان يمنع التغيير إلى الأبد بعد أول موعد؛ يحل محله
-- مفتاح بالنادي، ومحفّزان يفحصان الخدمة وقت كتابتها. القفل بترتيب التطبيق: المدرب ثم مواعيده.
SET LOCAL lock_timeout = '10s';
LOCK TABLE "service_coaches", "service_slots" IN ACCESS EXCLUSIVE MODE;

ALTER TABLE "service_coaches"
  ADD CONSTRAINT "service_coaches_id_club_key" UNIQUE ("id", "club_id");
ALTER TABLE "service_slots"
  DROP CONSTRAINT "service_slots_coach_fkey",
  ADD CONSTRAINT "service_slots_coach_fkey" FOREIGN KEY ("coach_id", "club_id")
    REFERENCES "service_coaches"("id", "club_id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "service_coaches" DROP CONSTRAINT "service_coaches_id_club_category_key";

-- كما في 20270112090100، ومعه: خدمة الموعد خدمة مدربه عند إنشائه وعند نقله (بعد قفل صف المدرب)، والمنقول تعود
-- طاقته الأصلية لأنه صار يدويًا عند مدرب آخر.
CREATE OR REPLACE FUNCTION protect_service_slot() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  coach_category text;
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
       AND (NEW.status, NEW.cancelled_at, NEW.capacity, NEW.booked_count, NEW.coach_id, NEW.auto,
            NEW.closed_auto, NEW.full_capacity)
       IS DISTINCT FROM
       (OLD.status, OLD.cancelled_at, OLD.capacity, OLD.booked_count, OLD.coach_id, OLD.auto,
        OLD.closed_auto, OLD.full_capacity) THEN
      RAISE EXCEPTION 'service_slot_cancelled_final';
    END IF;
    IF OLD.auto AND NOT NEW.auto AND NEW.full_capacity IS NOT NULL THEN
      NEW.capacity := NEW.full_capacity;
      NEW.full_capacity := NULL;
    END IF;
    -- إلغاء حجز في موعد مغلق لا يفتح مقعده (الطاقة لا تقل عن 1)
    IF NEW.full_capacity IS NOT NULL AND NEW.booked_count < OLD.booked_count THEN
      NEW.capacity := GREATEST(NEW.booked_count, 1);
    END IF;
    IF NEW.coach_id = OLD.coach_id THEN RETURN NEW; END IF;
  END IF;
  -- قفل صف المدرب يسلسل مواعيده: في READ COMMITTED ترى الجملة التالية ما اعتُمد قبل أخذ القفل
  SELECT c.category INTO coach_category
    FROM service_coaches c WHERE c.id = NEW.coach_id AND c.active FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'service_slot_coach_inactive'; END IF;
  IF coach_category <> NEW.category THEN RAISE EXCEPTION 'service_slot_coach_category'; END IF;
  IF EXISTS (
    SELECT 1 FROM service_slots s
    WHERE s.coach_id = NEW.coach_id AND s.status = 'open' AND s.id <> NEW.id
      AND s.starts_at < NEW.ends_at AND s.ends_at > NEW.starts_at
  ) THEN RAISE EXCEPTION 'service_slot_coach_overlap'; END IF;
  RETURN NEW;
END $$;

-- «الآن» هو updated_at الذي يكتبه التطبيق مع الحفظ؛ تعديل يدوي ينساه يفحص بوقت أقدم، أي بحذر أشد.
-- صف المدرب مقفول قبل هذا المحفّز، وكل موعد جديد يأخذ القفل نفسه: لا موعد يُفتح بين الفحص والتغيير. اسم القيد القديم
-- مقصود: النسخة الأقدم من الموقع تعرفه فتعرض سببها المفهوم بدل عطل.
CREATE FUNCTION protect_service_coach_category() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM service_slots s
    WHERE s.coach_id = NEW.id AND s.status = 'open' AND s.ends_at > NEW.updated_at
  ) THEN
    RAISE EXCEPTION 'service_coach_category_in_use'
      USING ERRCODE = '23503', CONSTRAINT = 'service_slots_coach_fkey';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER service_coach_category_integrity
BEFORE UPDATE ON service_coaches FOR EACH ROW
WHEN (NEW.category IS DISTINCT FROM OLD.category)
EXECUTE FUNCTION protect_service_coach_category();
