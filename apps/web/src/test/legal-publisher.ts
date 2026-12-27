import { createHash } from "node:crypto";
import {
  ABSENT_LOCK_TOKEN,
  latestRelease,
  listDraftEntries,
  publishContent,
  saveDraftEntries,
  staffActor,
  type Db,
  type DraftRow,
} from "@masar/db";
import { unwrap } from "@masar/db/test-support";
import {
  buildSnapshot,
  draftSettings,
  EMPTY_SLIDER,
  ok,
  SETTING_LOCALE,
  settingKey,
  type LegalSetting,
  type SettingId,
  type SettingValues,
} from "@masar/domain";

/** حفظ صفحة قانونية في المسودة ونشرها إصدارًا كما تفعل اللوحة، بقاعدة حقيقية. */
export interface LegalAuthor {
  readonly db: Db;
  readonly clubId: string;
  readonly staffId: string;
}
export type LegalPages = Partial<Record<Extract<SettingId, `legal.${string}`>, LegalSetting>>;
/** ومعها إعداد التجربة المجانية (القرار 184): يُنشر بالآلية نفسها. */
export type PublishedPages = LegalPages & Partial<Pick<SettingValues, "yalla.trial">>;

export const sha256Hex = (text: string) => createHash("sha256").update(text, "utf8").digest("hex");
const digestOf = (value: unknown) => sha256Hex(JSON.stringify(value));

export function legalPage(body: string, published = true): LegalSetting {
  return {
    published,
    reviewed: true,
    updatedOn: "2026-09-01",
    intro: { ar: "", en: "" },
    sections: [{ heading: { ar: "قسم", en: "Section" }, body: { ar: body, en: body } }],
  };
}

const signed = ({ clubId, staffId }: LegalAuthor) => ({
  clubId,
  staffId,
  actor: staffActor(staffId),
  now: new Date(),
});

/** يحفظ الصفحات في المسودة، بلا نشر. */
export async function draftLegalPages(author: LegalAuthor, pages: PublishedPages): Promise<void> {
  const rows = await listDraftEntries(author.db, author.clubId);
  for (const [id, value] of Object.entries(pages)) {
    const key = settingKey(id as SettingId);
    const lockToken = rows.find((row) => row.key === key)?.lockToken ?? ABSENT_LOCK_TOKEN;
    const saved = await saveDraftEntries(author.db, {
      ...signed(author),
      target: id,
      changes: [{ key, locale: SETTING_LOCALE, value, lockToken }],
    });
    unwrap(saved);
  }
}

/** يحفظ الصفحات وينشرها إصدارًا. */
export async function publishLegalPages(author: LegalAuthor, pages: PublishedPages): Promise<void> {
  const { db, clubId } = author;
  await draftLegalPages(author, pages);
  const snapshotOf = (entries: readonly DraftRow[]) =>
    buildSnapshot(new Map(), EMPTY_SLIDER, draftSettings(entries).settings);
  const published = await publishContent(db, {
    ...signed(author),
    expectedDigest: digestOf(snapshotOf(await listDraftEntries(db, clubId))),
    expectedLatestId: (await latestRelease(db, clubId))?.id ?? null,
    build: (current) => {
      const snapshot = snapshotOf(current);
      return ok({
        snapshot,
        digest: digestOf(snapshot),
        changedCount: 1,
        slider: EMPTY_SLIDER,
      });
    },
  });
  unwrap(published);
}
