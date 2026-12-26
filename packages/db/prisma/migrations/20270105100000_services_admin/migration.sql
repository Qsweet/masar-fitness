-- القرار 179: ما تحتاجه شاشات الخدمات في اللوحة من ملف المدرب: صورة من مكتبة الصور، ونبذة، وشهادات. أعمدة
-- إضافية على جدول من ترحيل 20270105090100 (فارغ والعلم مغلق). لا راتب ولا جوال ولا هوية ولا جنسية ولا ميلاد.
SET LOCAL lock_timeout = '10s';

ALTER TABLE "service_coaches"
  ADD COLUMN "photo_asset_id" UUID,
  ADD COLUMN "bio_ar" TEXT NOT NULL DEFAULT '',
  ADD COLUMN "bio_en" TEXT NOT NULL DEFAULT '',
  ADD COLUMN "certificates" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  ADD CONSTRAINT "service_coaches_bio_length"
    CHECK (char_length("bio_ar") <= 400 AND char_length("bio_en") <= 400),
  ADD CONSTRAINT "service_coaches_certificates_count" CHECK (cardinality("certificates") <= 12),
  -- صورة يستعملها مدرب لا تُحذف من المكتبة
  ADD CONSTRAINT "service_coaches_photo_asset_id_fkey" FOREIGN KEY ("photo_asset_id")
    REFERENCES "media_assets"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
CREATE INDEX "service_coaches_photo_asset_id_idx" ON "service_coaches"("photo_asset_id");
