import {
  ADMIN_ROUTES,
  contentNamespacePath,
  contentSettingPath,
  customerPath,
  installmentPlanPath,
  installmentStepPath,
  mediaAssetPath,
  orderCancelPath,
  orderIncidentPath,
  orderPath,
  orderContractAdminPath,
  orderRefundPath,
  orderSettlePath,
  planPath,
  planStatusPath,
  promotionPath,
  promotionStatusPath,
  showcaseOfferPath,
  releasePath,
  releaseRollbackPath,
  slidePath,
  slideRemovePath,
  integrationPath,
  staffMemberPath,
} from "@/config/admin";
import {
  blogArticlePath,
  blogPersonPath,
  blogPreviewPath,
  blogReferencesPath,
  blogReviewPath,
  blogStatusPath,
} from "@/config/admin-blog";
import { complaintAdminPath, COMPLAINT_ADMIN_ROUTES } from "@/config/admin-complaints";
import { PARTNER_ROUTES } from "@/config/admin-partners";
import {
  SERVICE_ROUTES,
  serviceClosePath,
  serviceCoachPath,
  servicePackagePath,
  servicePackageStatusPath,
  serviceSlotCancelPath,
  serviceSlotPath,
} from "@/config/admin-services";
import type { AdminDictionary } from "@/i18n/admin";

/** أسماء المسارات لمسار التنقل، من القاموس. */
/** مقاطع مجموعة المبيعات بأسمائها. */
function salesCrumbs({ nav, sales }: AdminDictionary): Record<string, string> {
  return {
    [ADMIN_ROUTES.sales]: sales.breadcrumbs.group,
    [ADMIN_ROUTES.orders]: nav.orders,
    [ADMIN_ROUTES.abandoned]: nav.abandoned,
    [orderPath("*")]: sales.breadcrumbs.order,
    [orderCancelPath("*")]: sales.breadcrumbs.cancel,
    [orderSettlePath("*")]: sales.breadcrumbs.settle,
    [orderIncidentPath("*")]: sales.breadcrumbs.incident,
    [orderContractAdminPath("*")]: sales.orders.detail.contract,
    [orderRefundPath("*")]: sales.breadcrumbs.refund,
    [ADMIN_ROUTES.customers]: nav.customers,
    [ADMIN_ROUTES.leads]: nav.leads,
    [customerPath("*")]: sales.breadcrumbs.customer,
    [ADMIN_ROUTES.plans]: nav.plans,
    [ADMIN_ROUTES.plansNew]: sales.breadcrumbs.planNew,
    [planPath("*")]: sales.breadcrumbs.plan,
    [planStatusPath("*")]: sales.breadcrumbs.planStatus,
    [ADMIN_ROUTES.promotions]: nav.promotions,
    [ADMIN_ROUTES.promotionsNew]: sales.breadcrumbs.promotionNew,
    [promotionPath("*")]: sales.breadcrumbs.promotion,
    [promotionStatusPath("*")]: sales.breadcrumbs.promotionStatus,
    [ADMIN_ROUTES.showcase]: nav.showcase,
    [ADMIN_ROUTES.showcaseNew]: sales.breadcrumbs.showcaseNew,
    [showcaseOfferPath("*")]: sales.breadcrumbs.showcaseOffer,
    [ADMIN_ROUTES.installments]: nav.installments,
    [ADMIN_ROUTES.installmentSettings]: sales.installments.title,
    [installmentPlanPath("*")]: sales.installmentDesk.plan.title,
    [installmentStepPath("*", "payment")]: sales.installmentDesk.payment.title,
    [installmentStepPath("*", "reschedule")]: sales.installmentDesk.reschedule.title,
    [installmentStepPath("*", "end")]: sales.installmentDesk.end.title,
    [ADMIN_ROUTES.salesSettings]: nav.salesSettings,
  };
}

/** مقاطع المدونة بأسمائها (القرار 121). */
function blogCrumbs({ nav, blog }: AdminDictionary): Record<string, string> {
  return {
    [ADMIN_ROUTES.blog]: nav.blog,
    [ADMIN_ROUTES.blogNew]: blog.create.title,
    [ADMIN_ROUTES.blogLaunch]: blog.launch.title,
    [blogArticlePath("*")]: blog.nav.editor,
    [blogReferencesPath("*")]: blog.nav.references,
    [blogPreviewPath("*")]: blog.nav.preview,
    [blogReviewPath("*")]: blog.nav.review,
    [blogStatusPath("*")]: blog.nav.status,
    [ADMIN_ROUTES.blogPeople]: nav.blogPeople,
    [ADMIN_ROUTES.blogPeopleNew]: blog.people.newTitle,
    [blogPersonPath("*")]: blog.people.title,
    [ADMIN_ROUTES.blogGeneration]: nav.blogGeneration,
  };
}

/** مقاطع الخدمات والحجوزات بأسمائها (القرار 179). */
function serviceCrumbs({ nav, services }: AdminDictionary): Record<string, string> {
  const { crumbs } = services;
  return {
    [SERVICE_ROUTES.overview]: services.group,
    [SERVICE_ROUTES.packages]: nav.servicePackages,
    [SERVICE_ROUTES.packagesNew]: crumbs.packageNew,
    [servicePackagePath("*")]: crumbs.package,
    [servicePackageStatusPath("*")]: crumbs.packageStatus,
    [SERVICE_ROUTES.coaches]: nav.serviceCoaches,
    [SERVICE_ROUTES.coachesNew]: crumbs.coachNew,
    [serviceCoachPath("*")]: crumbs.coach,
    [SERVICE_ROUTES.schedule]: nav.serviceSchedule,
    [SERVICE_ROUTES.slotsNew]: crumbs.slotNew,
    [serviceSlotPath("*")]: crumbs.slot,
    [serviceSlotCancelPath("*")]: crumbs.slotCancel,
    [SERVICE_ROUTES.bookings]: nav.serviceBookings,
    [SERVICE_ROUTES.settings]: nav.serviceSettings,
    [serviceClosePath("*")]: crumbs.close,
  };
}

export function crumbLabels(dictionary: AdminDictionary): Record<string, string> {
  const { nav, staffNew, breadcrumbs, content, slider, settings, partners } = dictionary;
  const settingPages = Object.entries(settings.items).map(([id, item]): [string, string] => [
    contentSettingPath(id),
    item.title,
  ]);
  const namespaces = Object.entries(content.namespaces).map(
    ([namespace, label]): [string, string] => [contentNamespacePath(namespace), label],
  );
  return {
    ...Object.fromEntries(namespaces),
    ...Object.fromEntries(settingPages),
    [ADMIN_ROUTES.contentSettings]: nav.contentSettings,
    [ADMIN_ROUTES.home]: breadcrumbs.root,
    [ADMIN_ROUTES.online]: nav.online,
    [ADMIN_ROUTES.onlinePrograms]: nav.onlinePrograms,
    [ADMIN_ROUTES.onlineCases]: nav.onlineCases,
    [ADMIN_ROUTES.onlineEnrollments]: nav.onlineEnrollments,
    [ADMIN_ROUTES.onlineScans]: nav.onlineScans,
    [ADMIN_ROUTES.onlineContent]: nav.onlineContent,
    [ADMIN_ROUTES.partners]: nav.partners,
    [PARTNER_ROUTES.create]: partners.breadcrumbs.newPartner,
    [PARTNER_ROUTES.offerCreate]: partners.breadcrumbs.newOffer,
    [PARTNER_ROUTES.codes]: partners.breadcrumbs.codes,
    [ADMIN_ROUTES.staff]: nav.staff,
    [ADMIN_ROUTES.staffNew]: staffNew.title,
    [staffMemberPath("*")]: breadcrumbs.staffMember,
    [ADMIN_ROUTES.audit]: nav.audit,
    [COMPLAINT_ADMIN_ROUTES.list]: nav.complaints,
    [COMPLAINT_ADMIN_ROUTES.summary]: dictionary.complaints.summary.title,
    [complaintAdminPath("*")]: dictionary.complaints.detail.crumb,
    [ADMIN_ROUTES.integrations]: nav.integrations,
    ...Object.fromEntries(
      Object.entries(dictionary.integrations.providers).map(([provider, item]) => [
        integrationPath(provider),
        item.name,
      ]),
    ),
    [ADMIN_ROUTES.account]: nav.account,
    [ADMIN_ROUTES.search]: dictionary.shell.searchPage.title,
    ...salesCrumbs(dictionary),
    ...blogCrumbs(dictionary),
    ...serviceCrumbs(dictionary),
    [ADMIN_ROUTES.content]: content.breadcrumbs.group,
    [ADMIN_ROUTES.contentTexts]: nav.contentTexts,
    [ADMIN_ROUTES.contentPublish]: content.breadcrumbs.publish,
    [ADMIN_ROUTES.contentHistory]: content.breadcrumbs.history,
    [ADMIN_ROUTES.contentDiscard]: content.breadcrumbs.discard,
    [releasePath("*")]: content.breadcrumbs.release,
    [releaseRollbackPath("*")]: content.breadcrumbs.rollback,
    [ADMIN_ROUTES.contentSlider]: slider.breadcrumbs.slider,
    [ADMIN_ROUTES.contentSliderNew]: slider.breadcrumbs.slideNew,
    [slidePath("*")]: slider.breadcrumbs.slide,
    [slideRemovePath("*")]: slider.breadcrumbs.remove,
    [ADMIN_ROUTES.contentMedia]: slider.breadcrumbs.media,
    [mediaAssetPath("*")]: slider.breadcrumbs.asset,
  };
}
