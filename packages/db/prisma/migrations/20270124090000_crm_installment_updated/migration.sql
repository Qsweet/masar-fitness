-- حدث «تغيّرت خطة تقسيط» لنظام علاقات العملاء (القرار 220). توسيع قيد وحده: لا صف يُمس ولا عمود يُضاف.
-- الصورة القديمة تعمل كما هي؛ صف من النوع الجديد بقي معلّقًا عند التراجع يرفضه المستقبِل فيذهب إلى المراجعة.
-- إن انتهت مهلة القفل: prisma migrate resolve --rolled-back 20270124090000_crm_installment_updated ثم migrate deploy.
BEGIN;
SET LOCAL lock_timeout = '60s';

ALTER TABLE "crm_outbox" DROP CONSTRAINT "crm_outbox_event_known";
ALTER TABLE "crm_outbox" ADD CONSTRAINT "crm_outbox_event_known"
  CHECK ("event" IN ('lead.created', 'order.paid', 'order.reversed', 'order.abandoned', 'order.incident', 'installment.updated'));

COMMIT;
