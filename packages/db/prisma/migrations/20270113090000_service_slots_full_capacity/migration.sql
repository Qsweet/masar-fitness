-- القرار 189: موعد تلقائي محجوز خرج من خطة المدرب (يوم إجازة جديد مثلًا) يبقى لمن حجزه ولا يقبل غيره: طاقته تصير عدد
-- المحجوز، وطاقته الأصلية تُحفظ هنا لتعود إن عادت الساعات. إضافي: عمود فارغ، ولا صف قائم يتغير.
SET LOCAL lock_timeout = '10s';

ALTER TABLE "service_slots"
  ADD COLUMN "full_capacity" SMALLINT,
  ADD CONSTRAINT "service_slots_full_capacity_range"
    CHECK ("full_capacity" IS NULL OR "full_capacity" BETWEEN "capacity" AND 35);
