import { installmentPlanPath } from "@/config/admin";
import { getAdminDictionary } from "@/i18n/admin";
import { loadPlan } from "@/server/admin/sales/installment-desk";
import { Card, CardLink, Facts } from "../ui/kit";
import { Amount } from "./order-parts";
import { PlanBadge } from "./plan-desk-parts";

/** في صفحة الطلب المقسَّط: ما حُصّل وما بقي، ورابط خطته. لا بطاقة لطلب دُفع كاملًا. */
export async function OrderInstallments({
  clubId,
  orderId,
}: {
  readonly clubId: string;
  readonly orderId: string;
}) {
  const plan = await loadPlan(clubId, orderId, new Date());
  if (plan === null) {
    return null;
  }
  const text = getAdminDictionary().sales.installmentDesk;
  const { facts } = text.plan;
  return (
    <Card
      title={text.orderCard.title}
      description={text.orderCard.lead}
      badge={<PlanBadge plan={plan} text={text} />}
      action={<CardLink href={installmentPlanPath(plan.orderId)}>{text.orderCard.open}</CardLink>}
    >
      <Facts
        items={[
          [facts.collected, <Amount key="collected" value={plan.collected} />],
          [facts.remaining, <Amount key="remaining" value={plan.remaining} />],
        ]}
      />
    </Card>
  );
}
