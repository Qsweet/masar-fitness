import {
  closeDigitalFreeze,
  DIGITAL_FREEZE_DAYS,
  digitalFreezeEndsAt,
  digitalFreezeState,
  type DigitalFreezeFacts,
} from "@masar/domain";
import { freezeText as t } from "@/i18n/dictionaries/online-freeze-ar";
import {
  closeLegacyFreezeAction,
  resumeFreezeAction,
  startFreezeAction,
} from "@/server/online/freeze-actions";
import type { FreezeRequestMeta } from "@/server/online/portal";
import { Card } from "./frame";
import { freezeCreditText, freezeInstantText } from "./freeze-format";
import { MemberForm } from "./member-form";

const ISO_DATE_LEN = 10;

function FreezeForm() {
  return (
    <Card title={t.title}>
      <MemberForm action={startFreezeAction} className="mo-form">
        <p className="mo-meta">{t.rule}</p>
        <p className="mo-meta">{t.credit}</p>
        <label>
          {t.duration}
          <select name="days" defaultValue={DIGITAL_FREEZE_DAYS[0]} required>
            {DIGITAL_FREEZE_DAYS.map((days) => (
              <option key={days} value={days}>
                {t.days[days]}
              </option>
            ))}
          </select>
        </label>
        <label className="mo-tick">
          <input type="checkbox" name="confirm" value="yes" required />
          {t.confirm}
        </label>
        <button className="mo-primary">{t.submit}</button>
      </MemberForm>
    </Card>
  );
}

function ActiveFreeze({ freeze }: { readonly freeze: DigitalFreezeFacts }) {
  return (
    <Card title={t.activeTitle}>
      <div className="mo-stack">
        <p className="mo-meta">
          {t.startedAt}: <strong>{freezeInstantText(freeze.startedAt)}</strong>
        </p>
        <p className="mo-meta">
          {t.endsAt}: <strong>{freezeInstantText(digitalFreezeEndsAt(freeze))}</strong>
        </p>
        <p className="mo-meta">{t.activeNote}</p>
        <MemberForm action={resumeFreezeAction}>
          <button className="mo-primary">{t.resume}</button>
        </MemberForm>
      </div>
    </Card>
  );
}

function UsedFreeze({ freeze, now }: { readonly freeze: DigitalFreezeFacts; readonly now: Date }) {
  const { creditedMs } = closeDigitalFreeze(freeze, freeze.endedAt ?? now);
  return (
    <Card title={t.usedTitle}>
      <p className="mo-meta">
        {t.used} <strong>{freezeCreditText(creditedMs)}</strong>
      </p>
    </Card>
  );
}

/** طلب من الكود القديم (قبل القرار 138): سجل فقط، لا يحجب ولا يمدّد ولا يستهلك التجميد المتاح. */
function LegacyFreeze({ request }: { readonly request: FreezeRequestMeta }) {
  return (
    <Card title={t.legacyTitle}>
      <div className="mo-stack">
        <p className="mo-meta">
          {t.legacyRequested}:{" "}
          <span dir="ltr">{request.requestedAtIso.slice(0, ISO_DATE_LEN)}</span>. {t.legacyNote}
        </p>
        <MemberForm action={closeLegacyFreezeAction}>
          <button className="mo-secondary">{t.legacyClose}</button>
        </MemberForm>
      </div>
    </Card>
  );
}

export function FreezeSection({
  freeze,
  legacy,
  now,
}: {
  readonly freeze: DigitalFreezeFacts | null;
  readonly legacy: FreezeRequestMeta | undefined;
  readonly now: Date;
}) {
  const active = digitalFreezeState(freeze, now) === "active";
  return (
    <>
      {freeze === null ? (
        <FreezeForm />
      ) : active ? (
        <ActiveFreeze freeze={freeze} />
      ) : (
        <UsedFreeze freeze={freeze} now={now} />
      )}
      {legacy?.status === "active" && legacy.dismissedAtIso === undefined && (
        <LegacyFreeze request={legacy} />
      )}
    </>
  );
}
