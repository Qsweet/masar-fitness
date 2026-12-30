-- القرار 219: آخر جواب من نادارو عن اشتراك صاحب الحساب. إضافي وحده: عمودان بلا قيمة افتراضية (بلا إعادة كتابة
-- للجدول). فارغان لكل عميل قائم، فلا يتغير سعر أحد حتى يدخل بجواله ويُسأل عنه.
SET LOCAL lock_timeout = '10s';

ALTER TABLE "customers"
  ADD COLUMN "club_member_until" DATE,
  ADD COLUMN "club_member_checked_at" TIMESTAMPTZ(3),
  ADD CONSTRAINT "customers_club_member_checked"
    CHECK ("club_member_until" IS NULL OR "club_member_checked_at" IS NOT NULL) NOT VALID;
