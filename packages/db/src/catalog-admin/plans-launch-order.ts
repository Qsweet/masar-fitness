/**
 * ترتيب عضويات النادي من الأقصر إلى الأطول (القرار 186). الاستيراد كتب للمسودات 0 و1 و2 وهي أرقام الباقات
 * القائمة نفسها، فيختلط الشهر بعد السنة. يُكتب الترتيب فقط ما دام لم يغيّره أحد: المسودات على رقم الاستيراد،
 * والقائمة مرتبة من الأقصر بلا تعديل ترتيب مسجَّل في التدقيق؛ وإلا يُذكر ولا يُمس.
 */
import type { LaunchCatalog, LaunchContext, LaunchStep, OrderMove } from "./plans-launch";
import type { CatalogProductDetail } from "./product-detail";

const ID = "order:club";

/** بترتيب القوائم نفسه: الرقم ثم الأقدم إنشاءً. */
function ascending(products: readonly CatalogProductDetail[]): boolean {
  return products.slice(1).every((product, index) => {
    const order = product.sortOrder - (products[index]?.sortOrder ?? 0);
    const age = product.createdAt.getTime() - (products[index]?.createdAt.getTime() ?? 0);
    return order > 0 || (order === 0 && age > 0);
  });
}

async function reorderedByStaff({ db, clubId }: LaunchContext, ids: readonly string[]) {
  const rows = await db.auditLog.findMany({
    where: {
      clubId,
      entityType: "product",
      entityId: { in: [...ids] },
      action: "product_updated",
    },
    select: { data: true },
  });
  return rows.some((row) => {
    const changed = (row.data as { changed?: unknown } | null)?.changed;
    return typeof changed === "string" && changed.split(",").includes("sort_order");
  });
}

export async function planOrder(
  context: LaunchContext,
  catalog: LaunchCatalog,
): Promise<LaunchStep> {
  const { data } = context;
  if (catalog.done.has(ID)) {
    return { id: ID, action: "done" };
  }
  const drafts = data.products
    .filter((line) => line.kind === "membership")
    .flatMap((line) => {
      const product = catalog.products.get(line.slug);
      return product === undefined || product.status === "archived"
        ? []
        : [{ product, imported: line.importedSortOrder }];
    });
  const live = [...catalog.products.values()].filter(
    ({ kind, status }) => kind === "membership" && status !== "archived",
  );
  const existing = data.existingMonths.flatMap(
    (months) => live.find((product) => product.currentVersion?.durationMonths === months) ?? [],
  );
  const wanted = [...drafts.map((draft) => draft.product), ...existing];
  if (ascending(wanted)) {
    return { id: ID, action: "keep", reason: "من الأقصر إلى الأطول: لا تغيير" };
  }
  const untouched =
    drafts.every(({ product, imported }) => product.sortOrder === imported) &&
    ascending(existing) &&
    !(await reorderedByStaff(
      context,
      wanted.map((product) => product.id),
    ));
  if (!untouched) {
    return { id: ID, action: "keep", reason: "غيّره المالك من اللوحة: لم يُمس" };
  }
  const moves = wanted
    .map((product, sortOrder): OrderMove => ({ product, sortOrder }))
    .filter(({ product, sortOrder }) => product.sortOrder !== sortOrder);
  return { id: ID, action: "order", moves };
}
