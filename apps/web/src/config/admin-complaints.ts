import { ADMIN_ROUTES } from "./admin";

/** مسارات الشكاوى في اللوحة (القرار 185). منفصلة ليبقى `admin.ts` ضمن حد طول الملف. */
const ROOT = `${ADMIN_ROUTES.home}/complaints`;

export const COMPLAINT_ADMIN_ROUTES = { list: ROOT, summary: `${ROOT}/summary` } as const;

export const complaintAdminPath = (id: string): string => `${ROOT}/${id}`;

export const COMPLAINTS_PAGE_SIZE = 50;

/** طول الملاحظة الداخلية، مطابق لقيد `complaint_notes`. */
export const COMPLAINT_NOTE_MAX = 2_000;
