import "server-only";
import { programSchema, type Program } from "@/features/online/model";
import { getSiteContent } from "../../content/site-content";
import { getDb } from "../../db";
import { mailConfig } from "../config";
import { featuredOffer } from "../offers";
import { hasEncryptionKey } from "../vault";
import { toTrialTerms, type TrialTerms } from "./terms";

/** للعرض وحده: مسودة الموظف في المعاينة، وإلا المنشور. */
export async function shownTrialTerms(): Promise<TrialTerms | null> {
  return toTrialTerms((await getSiteContent("ar")).settings);
}

export interface TrialProgram {
  readonly versionId: string;
  readonly program: Program;
}

/** البرنامج المعروض في صفحة يلا ستارت الأولى، أو null إن لم يكن معروضًا أو كان بلا تمارين. */
export async function trialProgram(): Promise<TrialProgram | null> {
  const offer = await featuredOffer();
  if (offer === undefined) return null;
  const row = await getDb().digitalOffer.findUnique({
    where: { versionId: offer.versionId },
    select: { content: true },
  });
  const program = programSchema.safeParse(row?.content);
  return program.success && program.data.sessions.length > 0
    ? { versionId: offer.versionId, program: program.data }
    : null;
}

/** بلا بريد لا يصل رابط، وبلا مفتاح بيانات لا تُحفظ إجابات السلامة: النموذج يقول إنها غير متاحة. */
export function trialServicesReady(): boolean {
  return mailConfig() !== null && hasEncryptionKey();
}
