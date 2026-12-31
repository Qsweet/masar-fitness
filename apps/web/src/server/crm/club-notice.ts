import "server-only";
import { MESSAGE_CONNECTION_LOST, type MessageOutcome } from "@masar/domain";
import { z } from "zod";
import { logger } from "@/server/logger";
import { failureOutcome } from "@/server/messaging/post-message";
import { memberTarget, postToClub } from "./member-link";

/**
 * تنبيه قسط من واتساب النادي في نادارو (القرار 220، docs/CRM_LINK.md). نادارو يرسل المعرّف الواحد مرة واحدة ويحترم من
 * أوقف رسائل النادي، ورده يفرّق بين ما لم يخرج (يُعاد) وما لا تُعرف نتيجته (يُراجع). لا رقم ولا نص في السجل.
 */
const NOTICE_TIMEOUT_MS = 20_000;
/** واتساب النادي مفصول أو نادارو مشغول: تتوقف الدورة وتُعاد لاحقًا. */
export const CLUB_DOWN = "club_down";
export const CLUB_OPTED_OUT = "opted_out";
/** نص أو رقم لا يقبله نادارو: الإعادة لن تغيّره. */
const CLUB_REJECTED = "club_rejected";
const HTTP_BAD_REQUEST = 400;

export interface ClubNotice {
  readonly id: string;
  readonly kind: string;
  readonly phoneE164: string;
  readonly text: string;
}

const refusalSchema = z.object({ reason: z.string() });

const OUTCOME_BY_REASON: Readonly<Partial<Record<string, MessageOutcome>>> = {
  blocked: { kind: "refused", reason: CLUB_OPTED_OUT },
  limited: { kind: "not_sent", reason: "club_limited" },
  /** تعذّر لهذا الرقم وحده (خطه مفصول أو رُفض): يُعاد بمهل متزايدة ثم يُراجع، ولا يوقف غيره. */
  refused: { kind: "not_sent", reason: "club_number_refused" },
  down: { kind: "not_sent", reason: CLUB_DOWN },
  busy: { kind: "not_sent", reason: CLUB_DOWN },
  unknown: { kind: "ambiguous", reason: MESSAGE_CONNECTION_LOST },
};

async function refusal(response: Response): Promise<MessageOutcome> {
  const { status } = response;
  const body: unknown = await response.json().catch(() => null);
  const parsed = refusalSchema.safeParse(body);
  const known = parsed.success ? OUTCOME_BY_REASON[parsed.data.reason] : undefined;
  logger.warn("crm.club_notice_refused", {
    status,
    reason: known === undefined ? null : known.kind,
  });
  if (known !== undefined) {
    return known;
  }
  return status === HTTP_BAD_REQUEST
    ? { kind: "refused", reason: CLUB_REJECTED }
    : { kind: "rejected", status };
}

export async function sendClubNotice(notice: ClubNotice): Promise<MessageOutcome> {
  const target = memberTarget();
  if (target === null) {
    return { kind: "not_sent", reason: "unconfigured" };
  }
  const { id, kind, phoneE164, text } = notice;
  const request = { id, event: "installment.notice", data: { mobile: phoneE164, kind, text } };
  try {
    const response = await postToClub(target, request, NOTICE_TIMEOUT_MS);
    if (!response.ok) {
      return await refusal(response);
    }
    await response.body?.cancel();
    return { kind: "accepted", status: response.status };
  } catch (error) {
    logger.warn("crm.club_notice_failed");
    return failureOutcome(error);
  }
}
