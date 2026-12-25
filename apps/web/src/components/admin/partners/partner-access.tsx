import { PARTNER_PIN_MAX_LENGTH, PARTNER_PIN_MIN_LENGTH } from "@masar/domain";
import type { AdminDictionary } from "@/i18n/admin";
import { fill } from "@/i18n/fill";
import { formatNumber } from "@/i18n/format";
import { setPartnerPinAction, unlockPartnerSignInAction } from "@/server/admin/actions/partners";
import { AdminForm } from "../admin-form";
import { TextField } from "../ui/fields";
import { Badge } from "../ui/kit";
import { SubmitButton } from "../ui/submit-button";
import styles from "./partners.module.css";

interface PartnerAccessProps {
  readonly partnerId: string;
  readonly partnerName: string;
  /** بلغ الشريك حد محاولات الدخول الخاطئة: يظهر فك القفل. */
  readonly locked: boolean;
  readonly text: AdminDictionary["partners"]["access"];
  readonly errors: AdminDictionary["errors"];
}

/** بوابة الشريك من بطاقته: رمز جديد يُخرج كل أجهزته، وفك قفل الدخول حين يبلغ حد المحاولات. */
export function PartnerAccess({
  partnerId,
  partnerName,
  locked,
  text,
  errors,
}: PartnerAccessProps) {
  return (
    <div className={styles.access}>
      {locked ? (
        <form action={unlockPartnerSignInAction} className={styles.locked}>
          <input type="hidden" name="partnerId" value={partnerId} />
          <Badge tone="warning">{text.locked}</Badge>
          <SubmitButton
            variant="ghost"
            size="small"
            label={fill(text.unlockLabel, { partner: partnerName })}
          >
            {text.unlock}
          </SubmitButton>
        </form>
      ) : null}
      <AdminForm
        action={setPartnerPinAction}
        labels={{ submit: text.submit, errors }}
        variant="secondary"
        inline
      >
        <input type="hidden" name="partnerId" value={partnerId} />
        <TextField
          id={`partner-pin-${partnerId}`}
          name="portalPin"
          label={text.newPin}
          hint={fill(text.newPinHint, { min: formatNumber(PARTNER_PIN_MIN_LENGTH) })}
          dir="ltr"
          minLength={PARTNER_PIN_MIN_LENGTH}
          maxLength={PARTNER_PIN_MAX_LENGTH}
          autoComplete="off"
          required
        />
      </AdminForm>
    </div>
  );
}
