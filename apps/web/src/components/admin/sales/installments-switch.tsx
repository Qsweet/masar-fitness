import type { AdminDictionary } from "@/i18n/admin";
import { switchInstallmentsAction } from "@/server/admin/actions/installment-desk";
import type { InstallmentReadiness } from "@/server/admin/sales/installments";
import { AdminForm } from "../admin-form";
import { Badge } from "../ui/kit";
import styles from "./plan-desk.module.css";

interface SwitchProps {
  readonly enabled: boolean;
  readonly readiness: InstallmentReadiness;
  readonly text: AdminDictionary["sales"]["installments"]["open"];
  readonly errors: Readonly<Record<string, string>>;
}

/** فتح التقسيط للعملاء أو إغلاقه، وقبل الفتح ما يلزمه وحال كل بند. لا زر فتح وفيها ناقص. */
export function InstallmentsSwitch({ enabled, readiness, text, errors }: SwitchProps) {
  const checks = Object.keys(text.checks) as (keyof typeof text.checks)[];
  const ready = checks.every((key) => readiness[key]);
  return (
    <div className={styles.stack} data-testid="installments-switch">
      <p>{enabled ? text.isOpen : text.isClosed}</p>
      {enabled ? null : (
        <>
          <strong>{text.before}</strong>
          <ul className={styles.checks}>
            {checks.map((key) => (
              <li key={key}>
                <span>{text.checks[key]}</span>
                <Badge tone={readiness[key] ? "success" : "warning"}>
                  {readiness[key] ? text.ready : text.missing}
                </Badge>
              </li>
            ))}
          </ul>
          <p className={styles.sub}>{text.jobs}</p>
        </>
      )}
      {enabled || ready ? (
        <AdminForm
          action={switchInstallmentsAction}
          labels={{ submit: enabled ? text.submitClose : text.submitOpen, errors }}
          variant={enabled ? "danger" : "primary"}
          inline
        >
          <input type="hidden" name="open" value={enabled ? "no" : "yes"} />
        </AdminForm>
      ) : null}
    </div>
  );
}
