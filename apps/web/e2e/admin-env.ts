import { tmpdir } from "node:os";
import { join } from "node:path";

/**
 * بيئة خادم لوحة التحكم في اختبارات المتصفح. المفتاح قيمة اختبار ثابتة (البايتات 0 إلى 31، وهي
 * `TEST_ADMIN_KEY` في مساعدات اختبار القاعدة) وليس سرًا: لا يُستعمل على أي خادم.
 */
export const ADMIN_E2E_KEY = "AAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8=";

/**
 * مفتاح خزنة يلا ستارت على خادمي اللوحة: قيمة اختبار ثابتة وليست سرًا. به يقرأ الخادم ما تختمه
 * `admin-online-support.ts` (ملف المشترك وسؤاله) ويختم رد المدرب وتوجيهه. `ONLINE_DATA_KEYS` فارغة
 * صراحةً، فحلقة مفاتيح من بيئة الصدفة لا تحل محله.
 */
export const ONLINE_E2E_DATA_KEY =
  "abababababababababababababababababababababababababababababababab";

export const ADMIN_ENV = {
  ADMIN_SECRET_KEY: ADMIN_E2E_KEY,
  ONLINE_DATA_KEY: ONLINE_E2E_DATA_KEY,
  ONLINE_DATA_KEYS: "",
} as const;

/**
 * مكتبة الصور على خادم اللوحة (ADMIN_A3_SLIDER §6.4): مجلد مؤقت خارج المستودع لكل منفذ، والرفع مفتوح،
 * والنسخ الاحتياطي غير معلن فيظهر تنبيهه.
 */
export function mediaEnv(port: number) {
  return {
    MEDIA_DIR: join(tmpdir(), `masar-e2e-media-${String(port)}`),
    MEDIA_UPLOADS: "yes",
    BACKUP_CONFIGURED: "",
  } as const;
}

/**
 * سجل النسخ الآلي على خادم اللوحة بمعاينة الشراء (docs/BACKUP.md §9): مجلد مؤقت لكل منفذ يكتب فيه
 * `preview-admin-backup.spec.ts` حالات السجل ويقرؤها الخادم مع كل طلب.
 */
export function backupStatusDir(port: number): string {
  return join(tmpdir(), `masar-e2e-backup-${String(port)}`);
}

/** ما يُشحن مغلقًا ويُختبر مفتوحًا على خادم اللوحة مع المعاينة: الخدمات (173) والشكاوى (185). */
export const FEATURES_OPEN = { SERVICES_ENABLED: "true", COMPLAINTS_ENABLED: "true" };
