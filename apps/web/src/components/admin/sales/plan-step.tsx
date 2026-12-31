import type { DeskInstallment, DeskPlan } from "@masar/db";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { installmentPlanPath } from "@/config/admin";
import { getAdminDictionary, type AdminDictionary } from "@/i18n/admin";
import { loadPlan } from "@/server/admin/sales/installment-desk";
import { AdminForm, type AdminAction } from "../admin-form";
import type { ButtonVariant } from "../ui/kit";
import { Alert, ButtonLink, Card, PageHeader } from "../ui/kit";
import type { DeskText } from "./plan-desk-parts";
import salesStyles from "./sales.module.css";

export interface StepContext {
  readonly plan: DeskPlan;
  readonly next: DeskInstallment;
  readonly text: DeskText;
  readonly errors: AdminDictionary["errors"];
}

interface StepText {
  readonly title: string;
  readonly consequences: readonly string[];
  readonly submit: string;
}

interface PlanStepProps {
  readonly clubId: string;
  readonly id: string;
  readonly available?: boolean;
  readonly action: AdminAction;
  readonly variant?: ButtonVariant;
  readonly step: (text: DeskText) => StepText;
  readonly lead: (context: StepContext) => string;
  readonly fields: (context: StepContext) => ReactNode;
}

/** صفحة فعل واحد على خطة قائمة، بعد حارس الصفحة: ما الذي يتغير وعواقبه، ثم حقوله وزره. تعمل بلا JavaScript. */
export async function PlanStep({
  clubId,
  id,
  available = true,
  action,
  variant = "primary",
  step,
  lead,
  fields,
}: PlanStepProps) {
  const plan = await loadPlan(clubId, id, new Date());
  if (plan === null) {
    notFound();
  }
  const { sales, errors } = getAdminDictionary();
  const text = sales.installmentDesk;
  const { title, consequences, submit } = step(text);
  const back = (
    <ButtonLink href={installmentPlanPath(id)} variant="ghost">
      {text.back}
    </ButtonLink>
  );
  if (!available || plan.next === null) {
    return (
      <>
        <PageHeader title={title}>{back}</PageHeader>
        <Alert tone="warning">{text.unavailable}</Alert>
      </>
    );
  }
  const context = { plan, next: plan.next, text, errors };
  return (
    <>
      <PageHeader title={title} description={lead(context)}>
        {back}
      </PageHeader>
      <Card narrow>
        <div className={salesStyles.stack}>
          <ul className={salesStyles.consequences}>
            {consequences.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
          <AdminForm action={action} labels={{ submit, errors }} variant={variant}>
            <input type="hidden" name="orderId" value={id} />
            <input type="hidden" name="sequence" value={plan.next.sequence} />
            {fields(context)}
          </AdminForm>
        </div>
      </Card>
    </>
  );
}
