-- القرار 181: سعر الأعضاء تلقائي وعلى منتجات مسمّاة. كوبون به يكشف لحامله هل صاحب الجوال عضو.
-- جدول العروض وحده، وصفوفه قليلة؛ لا صف قائم بهذه القيمة فالتحقق يمر.
SET LOCAL lock_timeout = '5s';
ALTER TABLE "promotions" ADD CONSTRAINT "promotions_member_audience_scope"
  CHECK ("audience"::text <> 'active_member' OR ("code" IS NULL AND "scope" = 'listed_products'));
