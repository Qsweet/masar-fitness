/** العروض القائمة في خطة الإطلاق (القرار 186): ما على باقة تُنشر يُراجع، وما على غيرها للعلم وحده. */
import type { Currency } from "@masar/domain";
import type { LaunchCatalog, LaunchContext, LaunchStep } from "./plans-launch";
import { productPromotions, type PromotedLine } from "./price-import-promotions";
import type { CatalogProductDetail } from "./product-detail";

function promoted(
  lineId: string,
  product: CatalogProductDetail,
  currency: Currency,
): PromotedLine | null {
  const version = product.currentVersion;
  return version === null || !(product.kind === "membership" || product.kind === "digital_program")
    ? null
    : {
        lineId,
        product: {
          productId: product.id,
          kind: product.kind,
          listPrice: { ...version.price, currency },
          paidMonths: version.durationMonths,
          paidDays: version.durationDays,
        },
      };
}

export async function launchPromotions(
  context: LaunchContext,
  catalog: LaunchCatalog,
  steps: readonly LaunchStep[],
) {
  const hidden = steps.flatMap((step) => (step.action === "hide" ? [step.product.id] : []));
  const publishing = steps.flatMap((step) =>
    step.action === "publish" ? [{ id: step.id, product: step.product }] : [],
  );
  const others = [...catalog.products.values()]
    .filter((product) => product.status === "active" && !hidden.includes(product.id))
    .map((product) => ({ id: product.slug, product }));
  const find = (lines: typeof others) =>
    productPromotions(context, (currency) =>
      lines
        .map((line) => promoted(line.id, line.product, currency))
        .filter((line) => line !== null),
    );
  return { promotions: await find(publishing), otherPromotions: await find(others) };
}
