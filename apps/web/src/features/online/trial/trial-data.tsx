import { online } from "@/i18n/dictionaries/online-ar";
import { trialText as t } from "@/i18n/dictionaries/trial-ar";
import { eraseTrial, leaveTrial, stopTrialOffers } from "@/server/online/trial/actions";
import { Card } from "../frame";
import { MemberForm } from "../member-form";

/** حقوق صاحب التجربة على بياناته ورسائله، قبل نهايتها وبعدها. */
export function TrialData({ offers }: { readonly offers: boolean }) {
  return (
    <Card title={t.data}>
      {offers && (
        <MemberForm className="mo-actions" action={stopTrialOffers}>
          <button className="mo-secondary">{t.stopOffers}</button>
        </MemberForm>
      )}
      <MemberForm className="mo-actions" action={leaveTrial}>
        <button className="mo-secondary">{t.leave}</button>
      </MemberForm>
      <details>
        <summary>{online.deleteProfile}</summary>
        <p className="mo-meta">{t.dataNote}</p>
        <MemberForm className="mo-form" action={eraseTrial}>
          <label className="mo-tick">
            <input type="checkbox" name="confirm" value={online.deleteProfile} required />
            {online.deleteProfile}
          </label>
          <button className="mo-secondary">{online.deleteProfile}</button>
        </MemberForm>
      </details>
    </Card>
  );
}
