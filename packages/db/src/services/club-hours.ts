/**
 * إعداد `club.hours` المنشور كما يقرؤه الموقع، لمن يعمل خارجه: مولّد المواعيد في عامل البريد وأمر إدخال المدربين
 * (القرار 189). الموقع لنادٍ واحد، ومحتواه محتوى أقدم نادٍ.
 */
import {
  ALL_SETTINGS_KEY,
  CLUB_HOURS_DEFAULT,
  SETTINGS,
  settingKey,
  snapshotSettings,
  type HoursSetting,
} from "@masar/domain";
import type { Db } from "../client";
import { findRelease, latestRelease, oldestClubId } from "../content/read-release";

/** null: نُشرت ساعات ولم تُقرأ. لا يُبنى جدول ولا يُزال موعد على ساعات مجهولة. */
export async function loadClubHours(db: Db): Promise<HoursSetting | null> {
  const clubId = await oldestClubId(db);
  const release = clubId === null ? null : await latestRelease(db, clubId);
  if (clubId === null || release === null) {
    return CLUB_HOURS_DEFAULT;
  }
  const { settings, dropped } = snapshotSettings(
    (await findRelease(db, clubId, release.id))?.snapshot,
  );
  if (dropped.includes(ALL_SETTINGS_KEY) || dropped.includes(settingKey("club.hours"))) {
    return null;
  }
  const published = settings.get("club.hours");
  return published === undefined ? CLUB_HOURS_DEFAULT : SETTINGS["club.hours"].read(published);
}
