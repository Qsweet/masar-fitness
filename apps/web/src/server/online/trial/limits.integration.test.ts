import { randomInt, randomUUID } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { LINK_SEND_LIMITS, TRIAL_LINK_LIMITS, type AuthLimitRule } from "@/config/auth-limits";
import { testDb } from "@/test/online-member-harness";
import type * as Throttle from "@/server/online/throttle";
import { HOME, newEmail, prepareTrials, request, sent, throttle } from "@/test/trial-harness";

/** حدود رابط التجربة بالمحدِّد نفسه على القاعدة: النموذج يراسل أي بريد، فالحد على صندوقه لا على نصه (القرار 184). */
const { addressSubject } = await import("../../http/client-ip");
const { logger } = await import("../../logger");
const { consumeLimits } = await import("../../rate-limit/shared");
const { allowSignInLink } = await vi.importActual<typeof Throttle>("../throttle");
const SENT = `${HOME}?notice=sent`;

prepareTrials();
beforeEach(() => {
  throttle.value = "real";
  freshIp();
});

function freshIp(): string {
  throttle.ip = `198.51.${String(randomInt(256))}.${String(randomInt(1, 255))}`;
  return throttle.ip;
}

/** يستهلك من حدٍّ ما يترك منه `left`. */
async function drain(rule: AuthLimitRule, subject: string, left: number) {
  for (let hit = rule.limit; hit > left; hit -= 1) await consumeLimits([{ rule, subject }]);
}

/** كل طلب من عنوان جديد، والرد واحد في كل حال. */
async function askAll(emails: readonly string[]) {
  for (const email of emails) {
    freshIp();
    expect(await request(email)).toBe(SENT);
  }
  return sent.map((mail) => mail.email);
}

describe("حدود رابط التجربة", () => {
  it("صيغ البريد نفسه بعد «+»: ثلاث رسائل في اليوم للصندوق كله، والرد واحد", async () => {
    const name = `victim-${randomUUID()}`;
    const forms = ["", "+1", "+2", "+3", "+4"].map((tag) => `${name}${tag}@example.test`);
    expect(await askAll(forms)).toEqual(forms.slice(0, TRIAL_LINK_LIMITS.mailboxDay.limit));
  });

  it("ونقاط Gmail وgooglemail صندوق واحد، والنقاط عند غيره بريدان", async () => {
    const name = `v${randomUUID().replaceAll("-", "")}`;
    const dotted = `v.${name.slice(1)}`;
    const gmail = [`${name}@gmail.com`, `${dotted}@gmail.com`, `${dotted}+a@googlemail.com`];
    expect(await askAll([...gmail, `${name}+b@gmail.com`])).toEqual(gmail);
    sent.length = 0;
    await askAll([1, 2, 3].map((tag) => `${name}+${String(tag)}@example.test`));
    expect(await askAll([`${dotted}@example.test`])).toHaveLength(4);
  });

  it("حد العنوان اليومي: لا رسالة بعده ولو تغير البريد", async () => {
    await drain(TRIAL_LINK_LIMITS.ipDay, addressSubject(throttle.ip), 1);
    expect([await request(newEmail()), await request(newEmail())]).toEqual([SENT, SENT]);
    expect(sent).toHaveLength(1);
  });

  it("طلبات التجربة لا تنقص حصة رابط الدخول للبريد نفسه من العنوان نفسه", async () => {
    const email = newEmail();
    for (let ask = 0; ask < TRIAL_LINK_LIMITS.mailboxDay.limit; ask += 1) await request(email);
    for (let ask = 0; ask < LINK_SEND_LIMITS.emailWindow.limit; ask += 1)
      expect(await allowSignInLink(throttle.ip, email)).toBe("allowed");
  });

  it("حد الموقع اليومي: تتوقف رسائل التجربة كلها، ويُسجَّل بلوغه مرة", async () => {
    await testDb()
      .$executeRaw`DELETE FROM rate_limit_counters WHERE scope = ${TRIAL_LINK_LIMITS.siteDay.scope}`;
    const log = vi.spyOn(logger, "error");
    await drain(TRIAL_LINK_LIMITS.siteDay, "site", 1);
    const emails = [newEmail(), newEmail(), newEmail()];
    expect(await askAll(emails)).toEqual(emails.slice(0, 1));
    const reached = log.mock.calls.filter(([event]) => event.includes("site_cap_reached"));
    expect(reached).toHaveLength(1);
    log.mockRestore();
  });
});
