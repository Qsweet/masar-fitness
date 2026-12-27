-- القرار 185: ربط المسؤول عن الشكوى وكاتب الملاحظة بحساب موظف. الجدول الحي الوحيد هنا staff_users
-- (SHARE ROW EXCLUSIVE لحظة المفتاحين، بلا مسح لأن الجدولين المُحيلين فارغان).
-- إن انتهت مهلة القفل لا يتغير شيء: prisma migrate resolve --rolled-back 20270109090100_complaints_staff ثم migrate deploy.
BEGIN;
SET LOCAL lock_timeout = '10s';

ALTER TABLE "complaints" ADD CONSTRAINT "complaints_assignee_id_fkey"
  FOREIGN KEY ("assignee_id") REFERENCES "staff_users"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "complaint_notes" ADD CONSTRAINT "complaint_notes_author_id_fkey"
  FOREIGN KEY ("author_id") REFERENCES "staff_users"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

COMMIT;
