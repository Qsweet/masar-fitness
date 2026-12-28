import { CLICK_ID_PARAMS } from "@masar/domain";
import { decodeTouch } from "./touch";

/** معرّف النقر يدل على منصة الإعلان. المعرّف نفسه لا يخرج. */
const NETWORK_BY_CLICK_ID: Readonly<Record<(typeof CLICK_ID_PARAMS)[number], string>> = {
  gclid: "google",
  gbraid: "google",
  wbraid: "google",
  fbclid: "meta",
  ScCid: "snapchat",
  ttclid: "tiktok",
  twclid: "x",
  oppref: "chatgpt",
};

function campaignTouch(value: unknown) {
  const touch = decodeTouch(value);
  if (touch === null) {
    return null;
  }
  const { values } = touch;
  const click = CLICK_ID_PARAMS.find((name) => values[name] !== undefined);
  return {
    network: click === undefined ? null : NETWORK_BY_CLICK_ID[click],
    source: values.utm_source ?? null,
    medium: values.utm_medium ?? null,
    campaign: values.utm_campaign ?? null,
    content: values.utm_content ?? null,
    term: values.utm_term ?? null,
    landing: touch.landing ?? null,
  };
}

/** مصدر الحملة (القرار 206): أول لمسة وآخرها بلا معرّف نقر، أو null بلا حملة. */
export function campaignOf(touches: { first: unknown; last: unknown } | null | undefined) {
  const last = campaignTouch(touches?.last);
  return last === null ? null : { first: campaignTouch(touches?.first), last };
}
