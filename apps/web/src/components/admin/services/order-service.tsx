import { findServiceEntitlement } from "@masar/db";
import { hasPermission, type StaffRole } from "@masar/domain";
import { serviceClosePath } from "@/config/admin-services";
import type { AdminDictionary } from "@/i18n/admin";
import { getDb } from "@/server/db";
import { isServicesEnabled } from "@/server/services/flag";
import { packageShape } from "@/server/admin/services/package-view";
import { ButtonLink, Card, Facts } from "../ui/kit";

/** باقة الخدمة على الطلب: خدمتها وحالها، ورابط إغلاقها لمن يملكه. لا تظهر والعلم مغلق ولا لطلب بلا خدمة. */
export async function OrderServiceCard({
  orderId,
  role,
  dictionary,
}: {
  readonly orderId: string;
  readonly role: StaffRole;
  readonly dictionary: AdminDictionary;
}) {
  if (!isServicesEnabled() || !hasPermission(role, "services.read")) {
    return null;
  }
  const entitlement = await findServiceEntitlement(getDb(), orderId, new Date());
  if (entitlement === null) {
    return null;
  }
  const text = dictionary.serviceDesk.close;
  const closable = entitlement.state === "active" || entitlement.state === "expired";
  return (
    <Card
      title={text.orderCard}
      action={
        closable && hasPermission(role, "services.manage") ? (
          <ButtonLink href={serviceClosePath(orderId)}>{text.link}</ButtonLink>
        ) : undefined
      }
    >
      <Facts
        items={[
          [text.service, dictionary.services.categories[entitlement.category]],
          [text.bought, packageShape(entitlement, dictionary.services.packages)],
          [text.state, text.states[entitlement.state]],
        ]}
      />
    </Card>
  );
}
