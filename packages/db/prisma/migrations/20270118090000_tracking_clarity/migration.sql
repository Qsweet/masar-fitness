-- القرار 215: Microsoft Clarity منصة قياس في المتصفح وحده. توسيع قيد الربط فقط: لا صف يُمس ولا عمود يُضاف،
-- ولا تدخل الطابور الخادمي. الصورة القديمة تعمل كما هي.
-- إن انتهت مهلة القفل: prisma migrate resolve --rolled-back 20270118090000_tracking_clarity ثم migrate deploy.
BEGIN;
SET LOCAL lock_timeout = '60s';

ALTER TABLE "tracking_integrations" DROP CONSTRAINT "tracking_integrations_provider_known";
ALTER TABLE "tracking_integrations" ADD CONSTRAINT "tracking_integrations_provider_known"
  CHECK ("provider" IN ('gtm', 'ga4', 'google_ads', 'meta', 'snap', 'tiktok', 'x', 'openai', 'clarity'));

COMMIT;
