import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { SignedCopy } from "@/components/contract/signed-copy";
import { CLUB_TIME_ZONE } from "@/config/site-settings/club";
import { YALLA_SIGNED_CONTRACT_PATH } from "@/config/routes";
import { contractAr } from "@/i18n/dictionaries/contract-ar";
import { fill } from "@/i18n/fill";
import { getOrderContract, isUnpaid } from "@/server/contract/signed";
import {
  hasSignedContract,
  readOwnContracts,
  type OwnContract,
} from "@/server/online/signed-contracts";
import { Card } from "./frame";
import { SupportLink } from "./support-link";

const t = contractAr.copy;

function copyPath(orderId: string): string {
  return `${YALLA_SIGNED_CONTRACT_PATH}?order=${orderId}`;
}

/** رابط النسخة الموقّعة حين توجد: في صفحة حالة الطلب وصفحة الحساب. */
export async function SignedContractLink({ orderIds }: { readonly orderIds: readonly string[] }) {
  return (await hasSignedContract(orderIds)) ? (
    <Link className="mo-link" href={YALLA_SIGNED_CONTRACT_PATH}>
      {t.open}
    </Link>
  ) : null;
}

/** نموذج طلب قائم عاد بتوقيع آخر: الطلب قائم وباسم من وُقّع. المستدعي أثبت أنه طلب هذا المتصفح. */
export async function SignedBeforeNotice({ orderId }: { readonly orderId: string }) {
  const contract = await getOrderContract(orderId);
  return contract === null ? null : (
    <div className="mo-notice" role="status" data-testid="signed-notice">
      <p>{fill(contractAr.existing.notice, { name: contract.signerName })}</p>
      <SupportLink />
    </div>
  );
}

function OtherCopies({ others }: { readonly others: readonly OwnContract[] }) {
  return others.length === 0 ? null : (
    <Card title={t.others}>
      <ul className="mo-list">
        {others.map(({ orderId, reference }) => (
          <li key={orderId}>
            <Link className="mo-link" href={copyPath(orderId)}>
              <bdi>{reference}</bdi>
            </Link>
          </li>
        ))}
      </ul>
    </Card>
  );
}

/**
 * نسخ المشترك من عقوده: لصاحب كوكي الشراء أو جلسة الحساب وحدهما. طلب ليس له يُعامَل كغير الموجود، فلا يُعرف من
 * الرابط أنه موجود.
 */
export async function SignedContract({ orderId }: { readonly orderId: string | undefined }) {
  const contracts = await readOwnContracts();
  if (contracts === null) redirect("/online/sign-in");
  const shown =
    orderId === undefined ? contracts[0] : contracts.find((own) => own.orderId === orderId);
  if (shown === undefined) notFound();
  return (
    <div className="mo-legal">
      <header className="mo-heading">
        <h1>{contractAr.titles.yalla}</h1>
        <p>{t.lead}</p>
      </header>
      <Card>
        <SignedCopy
          contract={shown}
          labels={t}
          reference={shown.reference}
          timeZone={CLUB_TIME_ZONE}
          locale="ar"
          signedLocale="ar"
          unpaid={isUnpaid(shown.status)}
          printClass="mo-primary"
        />
      </Card>
      <OtherCopies others={contracts.filter((own) => own !== shown)} />
    </div>
  );
}
